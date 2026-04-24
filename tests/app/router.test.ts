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
    const sent: Array<{ text: string; contextToken?: string }> = [];
    const loadSessionSpy = vi
      .spyOn(sessionStore, "loadSession")
      .mockRejectedValueOnce(new Error("disk unavailable"));
    const runCodex = vi.fn<(args: RunOnceArgs) => Promise<RunOnceResult>>();
    runCodex.mockResolvedValue({ status: "ok", finalText: "unused" } as RunOnceResult);

    const router = createRouter({
      dataDir: await makeDataDir(),
      runCodex,
      sendText: async (_peerId, text, contextToken) => {
        sent.push({ text, contextToken });
      },
    });

    await router.handleInbound({
      peerId: "user@im.wechat",
      text: "first",
      contextToken: "ctx-1",
      nextBuf: "buf-1",
    });

    await router.handleInbound({
      peerId: "user@im.wechat",
      text: "second",
      contextToken: "ctx-2",
      nextBuf: "buf-2",
    });

    expect(loadSessionSpy).toHaveBeenCalledTimes(4);
    expect(runCodex).toHaveBeenCalledTimes(1);
    expect(sent.some((item) => item.text === "Request failed. Please retry.")).toBe(
      true,
    );
    expect(sent.some((item) => item.text === "Received, processing.")).toBe(true);
  });
});
