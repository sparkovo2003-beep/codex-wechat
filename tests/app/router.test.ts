import { mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";

import { afterEach, describe, expect, it, vi } from "vitest";

import createRouter from "../../src/app/router.js";
import type { RunOnceArgs, RunOnceResult } from "../../src/codex/runner.js";
import * as sessionStore from "../../src/session/store.js";

const tempRoots: string[] = [];

afterEach(async () => {
  vi.restoreAllMocks();
  await Promise.all(
    tempRoots.splice(0).map((tempRoot) =>
      rm(tempRoot, { recursive: true, force: true }),
    ),
  );
});

async function makeDataDir(): Promise<string> {
  const tempRoot = await mkdtemp(path.join(os.tmpdir(), "weixin-router-test-"));
  tempRoots.push(tempRoot);
  return tempRoot;
}

describe("router", () => {
  it("sends processing and final chunks for one inbound message", async () => {
    const sent: Array<{ text: string; contextToken?: string }> = [];
    const router = createRouter({
      dataDir: await makeDataDir(),
      runnerDefaults: {
        profile: "default",
        model: "gpt-5.4-mini",
        timeoutMs: 120000,
        verbosity: "medium",
      },
      typing: {
        withTyping: async (_peerId, _contextToken, run) => run(),
      },
      runCodex: async ({ onChunk }) => {
        await onChunk("first paragraph\n\nsecond paragraph");
        return {
          status: "ok",
          finalText: "first paragraph\n\nsecond paragraph",
        };
      },
      sendText: async (_peerId, text, contextToken) => {
        sent.push({ text, contextToken });
      },
    });

    await router.handleInbound({
      peerId: "user@im.wechat",
      text: "hello",
      contextToken: "ctx-1",
      nextBuf: "buf-1",
    });

    expect(sent[0]?.text).toContain("Received");
    expect(sent.some((item) => item.text.includes("first paragraph"))).toBe(true);
    expect(sent.every((item) => item.contextToken === "ctx-1")).toBe(true);
  });

  it("drains queued follow-up text with the latest context token", async () => {
    const sent: Array<{ text: string; contextToken?: string }> = [];
    let releaseFirstRun: (() => void) | undefined;
    const firstRunStarted = new Promise<void>((resolve) => {
      releaseFirstRun = resolve;
    });
    const firstRunEntered = vi.fn();

    const router = createRouter({
      dataDir: await makeDataDir(),
      runnerDefaults: {
        profile: "default",
        model: "gpt-5.4-mini",
        timeoutMs: 120000,
        verbosity: "medium",
      },
      typing: {
        withTyping: async (_peerId, _contextToken, run) => run(),
      },
      runCodex: async ({ input, onChunk }) => {
        if (input === "first") {
          firstRunEntered();
          await firstRunStarted;
        }

        await onChunk(`reply for ${input}`);
        return { status: "ok", finalText: `reply for ${input}` };
      },
      sendText: async (_peerId, text, contextToken) => {
        sent.push({ text, contextToken });
      },
    });

    const first = router.handleInbound({
      peerId: "user@im.wechat",
      text: "first",
      contextToken: "ctx-1",
      nextBuf: "buf-1",
    });

    await vi.waitFor(() => expect(firstRunEntered).toHaveBeenCalledTimes(1));

    await router.handleInbound({
      peerId: "user@im.wechat",
      text: "second",
      contextToken: "ctx-2",
      nextBuf: "buf-2",
    });

    releaseFirstRun?.();

    await first;

    expect(sent.some((item) => item.text.includes("reply for second"))).toBe(true);
    expect(
      sent.some(
        (item) =>
          item.text.includes("reply for second") && item.contextToken === "ctx-2",
      ),
    ).toBe(true);
  });

  it("releases the contact lock when session initialization fails", async () => {
    const loadSessionSpy = vi
      .spyOn(sessionStore, "loadSession")
      .mockRejectedValueOnce(new Error("disk unavailable"));
    const runCodex = vi.fn<(args: RunOnceArgs) => Promise<RunOnceResult>>();
    runCodex.mockResolvedValue({ status: "ok", finalText: "unused" } as RunOnceResult);

    const router = createRouter({
      dataDir: await makeDataDir(),
      runnerDefaults: {
        profile: "default",
        model: "gpt-5.4-mini",
        timeoutMs: 120000,
        verbosity: "medium",
      },
      typing: {
        withTyping: async (_peerId, _contextToken, run) => run(),
      },
      runCodex,
      sendText: async () => {},
    });

    await expect(
      router.handleInbound({
        peerId: "user@im.wechat",
        text: "first",
        contextToken: "ctx-1",
        nextBuf: "buf-1",
      }),
    ).rejects.toThrow(/disk unavailable/i);

    await expect(
      router.handleInbound({
        peerId: "user@im.wechat",
        text: "second",
        contextToken: "ctx-2",
        nextBuf: "buf-2",
      }),
    ).resolves.toBeUndefined();

    expect(loadSessionSpy).toHaveBeenCalledTimes(3);
    expect(runCodex).toHaveBeenCalledTimes(1);
  });

  it("updates per-contact runner overrides without invoking Codex", async () => {
    const sent: string[] = [];
    const runCodex = vi.fn();
    const router = createRouter({
      dataDir: await makeDataDir(),
      runnerDefaults: {
        profile: "default",
        model: "gpt-5.4-mini",
        timeoutMs: 120000,
        verbosity: "medium",
      },
      typing: {
        withTyping: async (_peerId, _contextToken, run) => run(),
      },
      runCodex,
      sendText: async (_peerId, text) => {
        sent.push(text);
      },
    });

    await router.handleInbound({
      peerId: "user@im.wechat",
      text: "/runner model gpt-5.4",
      contextToken: "ctx-1",
      nextBuf: "buf-1",
    });

    expect(runCodex).not.toHaveBeenCalled();
    expect(sent[0]).toContain("model");
  });

  it("passes the effective runner config into Codex for normal chat", async () => {
    let capturedModel = "";
    const router = createRouter({
      dataDir: await makeDataDir(),
      runnerDefaults: {
        profile: "default",
        model: "gpt-5.4-mini",
        timeoutMs: 120000,
        verbosity: "medium",
      },
      typing: {
        withTyping: async (_peerId, _contextToken, run) => run(),
      },
      runCodex: async ({ runnerConfig, onChunk }) => {
        capturedModel = runnerConfig?.model ?? "";
        await onChunk("ok");
        return { status: "ok", finalText: "ok" };
      },
      sendText: async () => {},
    });

    await router.handleInbound({
      peerId: "user@im.wechat",
      text: "/runner model gpt-5.4",
      contextToken: "ctx-1",
      nextBuf: "buf-1",
    });

    await router.handleInbound({
      peerId: "user@im.wechat",
      text: "explain this",
      contextToken: "ctx-2",
      nextBuf: "buf-2",
    });

    expect(capturedModel).toBe("gpt-5.4");
  });

  it("sanitizes bridge-visible Codex output before sending and persisting it", async () => {
    const dataDir = await makeDataDir();
    const sent: string[] = [];
    const router = createRouter({
      dataDir,
      runnerDefaults: {
        profile: "default",
        model: "gpt-5.4-mini",
        timeoutMs: 120000,
        verbosity: "medium",
      },
      typing: {
        withTyping: async (_peerId, _contextToken, run) => run(),
      },
      runCodex: async ({ onChunk }) => {
        await onChunk(
          [
            "codex",
            "exec",
            "succeeded in 10ms:",
            "最终说明第一段。",
            "",
            "tokens used",
            "12,345",
          ].join("\n"),
        );
        return {
          status: "ok",
          finalText: [
            "codex",
            "最终说明第一段。",
            "",
            "exec",
            "最终说明第二段。",
            "",
            "tokens used",
            "12,345",
          ].join("\n"),
        };
      },
      sendText: async (_peerId, text) => {
        sent.push(text);
      },
    });

    await router.handleInbound({
      peerId: "user@im.wechat",
      text: "hello",
      contextToken: "ctx-1",
      nextBuf: "buf-1",
    });

    expect(sent.some((text) => text.includes("最终说明第一段。"))).toBe(true);
    expect(sent.join("\n")).not.toContain("succeeded in");
    expect(sent.join("\n")).not.toContain("tokens used");
    expect(sent.join("\n")).not.toContain("\nexec\n");

    const session = await sessionStore.loadSession(dataDir, "user@im.wechat");
    expect(session?.history.at(-1)?.text).toBe("最终说明第一段。\n\n最终说明第二段。");
  });

  it("requires explicit authorization before enabling execute mode", async () => {
    const sent: string[] = [];
    const runCodex = vi.fn();
    const router = createRouter({
      dataDir: await makeDataDir(),
      runnerDefaults: {
        profile: "default",
        model: "gpt-5.4-mini",
        timeoutMs: 120000,
        verbosity: "medium",
      },
      typing: {
        withTyping: async (_peerId, _contextToken, run) => run(),
      },
      runCodex,
      sendText: async (_peerId, text) => {
        sent.push(text);
      },
    });

    await router.handleInbound({
      peerId: "user@im.wechat",
      text: "/mode execute",
      contextToken: "ctx-1",
      nextBuf: "buf-1",
    });

    expect(runCodex).not.toHaveBeenCalled();
    expect(sent.at(-1)).toContain("/auth allow");
  });

  it("runs Codex in execute mode after /auth allow and falls back on revoke", async () => {
    const modes: Array<RunOnceArgs["mode"]> = [];
    const router = createRouter({
      dataDir: await makeDataDir(),
      runnerDefaults: {
        profile: "default",
        model: "gpt-5.4-mini",
        timeoutMs: 120000,
        verbosity: "medium",
      },
      typing: {
        withTyping: async (_peerId, _contextToken, run) => run(),
      },
      runCodex: async ({ mode, onChunk }) => {
        modes.push(mode);
        await onChunk("ok");
        return { status: "ok", finalText: "ok" };
      },
      sendText: async () => {},
    });

    await router.handleInbound({
      peerId: "user@im.wechat",
      text: "/auth allow",
      contextToken: "ctx-1",
      nextBuf: "buf-1",
    });
    await router.handleInbound({
      peerId: "user@im.wechat",
      text: "/mode execute",
      contextToken: "ctx-2",
      nextBuf: "buf-2",
    });
    await router.handleInbound({
      peerId: "user@im.wechat",
      text: "make a change",
      contextToken: "ctx-3",
      nextBuf: "buf-3",
    });
    await router.handleInbound({
      peerId: "user@im.wechat",
      text: "/auth revoke",
      contextToken: "ctx-4",
      nextBuf: "buf-4",
    });
    await router.handleInbound({
      peerId: "user@im.wechat",
      text: "explain this",
      contextToken: "ctx-5",
      nextBuf: "buf-5",
    });

    expect(modes).toEqual(["execute", "read_only"]);
  });

  it("routes /send image without invoking Codex", async () => {
    const sent: string[] = [];
    const sendMediaFile = vi.fn().mockResolvedValue(undefined);
    const runCodex = vi.fn();
    const router = createRouter({
      dataDir: await makeDataDir(),
      runnerDefaults: {
        profile: "default",
        model: "gpt-5.4-mini",
        timeoutMs: 120000,
        verbosity: "medium",
      },
      typing: {
        withTyping: async (_peerId, _contextToken, run) => run(),
      },
      runCodex,
      sendText: async (_peerId, text) => {
        sent.push(text);
      },
      sendMediaFile,
    });

    await router.handleInbound({
      peerId: "user@im.wechat",
      text: "/send image D:\\tmp\\photo.png",
      contextToken: "ctx-1",
      nextBuf: "buf-1",
    });

    expect(runCodex).not.toHaveBeenCalled();
    expect(sendMediaFile).toHaveBeenCalledWith(
      "user@im.wechat",
      "image",
      "D:\\tmp\\photo.png",
      "ctx-1",
    );
    expect(sent).toEqual([]);
  });

  it("replies with an error when media sending fails instead of throwing to the poll loop", async () => {
    const sent: string[] = [];
    const sendMediaFile = vi.fn().mockRejectedValue(new Error("ENOENT: missing file"));
    const router = createRouter({
      dataDir: await makeDataDir(),
      runnerDefaults: {
        profile: "default",
        model: "gpt-5.4-mini",
        timeoutMs: 120000,
        verbosity: "medium",
      },
      typing: {
        withTyping: async (_peerId, _contextToken, run) => run(),
      },
      runCodex: vi.fn(),
      sendText: async (_peerId, text) => {
        sent.push(text);
      },
      sendMediaFile,
    });

    await expect(
      router.handleInbound({
        peerId: "user@im.wechat",
        text: "/send image <D:\\tmp\\missing.png>",
        contextToken: "ctx-1",
        nextBuf: "buf-1",
      }),
    ).resolves.toBeUndefined();

    expect(sent.at(-1)).toContain("Request failed");
  });
});
