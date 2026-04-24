import { mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";

import { afterEach, describe, expect, it } from "vitest";

import {
  loadSession,
  saveSession,
  upsertSession,
} from "../../src/session/store.js";

const tempRoots: string[] = [];

afterEach(async () => {
  await Promise.all(
    tempRoots.splice(0).map((tempRoot) =>
      rm(tempRoot, { recursive: true, force: true }),
    ),
  );
});

async function makeTempRoot(): Promise<string> {
  const tempRoot = await mkdtemp(path.join(os.tmpdir(), "weixin-session-test-"));
  tempRoots.push(tempRoot);
  return tempRoot;
}

describe("session store", () => {
  it("round-trips saved session data", async () => {
    const tempRoot = await makeTempRoot();

    await saveSession(tempRoot, {
      peerId: "user@im.wechat",
      wechatContextToken: "ctx-1",
      mode: "read_only",
      history: [],
      lastRun: null,
    });

    const session = await loadSession(tempRoot, "user@im.wechat");

    expect(session?.peerId).toBe("user@im.wechat");
    expect(session?.wechatContextToken).toBe("ctx-1");
  });

  it("persists colliding-looking peer ids independently", async () => {
    const tempRoot = await makeTempRoot();

    await saveSession(tempRoot, {
      peerId: "user@im.wechat",
      wechatContextToken: "ctx-at",
      mode: "read_only",
      history: [],
      lastRun: null,
    });
    await saveSession(tempRoot, {
      peerId: "user_im.wechat",
      wechatContextToken: "ctx-underscore",
      mode: "read_only",
      history: [],
      lastRun: null,
    });

    const atSession = await loadSession(tempRoot, "user@im.wechat");
    const underscoreSession = await loadSession(tempRoot, "user_im.wechat");

    expect(atSession).toMatchObject({
      peerId: "user@im.wechat",
      wechatContextToken: "ctx-at",
    });
    expect(underscoreSession).toMatchObject({
      peerId: "user_im.wechat",
      wechatContextToken: "ctx-underscore",
    });
  });

  it("persists case-insensitive filename collisions independently", async () => {
    const tempRoot = await makeTempRoot();

    await saveSession(tempRoot, {
      peerId: "  @",
      wechatContextToken: "ctx-a",
      mode: "read_only",
      history: [],
      lastRun: null,
    });
    await saveSession(tempRoot, {
      peerId: "  Z",
      wechatContextToken: "ctx-z",
      mode: "read_only",
      history: [],
      lastRun: null,
    });

    const atSession = await loadSession(tempRoot, "  @");
    const zSession = await loadSession(tempRoot, "  Z");

    expect(atSession).toMatchObject({
      peerId: "  @",
      wechatContextToken: "ctx-a",
    });
    expect(zSession).toMatchObject({
      peerId: "  Z",
      wechatContextToken: "ctx-z",
    });
  });

  it("applies defaults on first upsert and merges later patches", async () => {
    const tempRoot = await makeTempRoot();

    const first = await upsertSession(tempRoot, "user@im.wechat", {
      wechatContextToken: "ctx-1",
    });

    expect(first).toEqual({
      peerId: "user@im.wechat",
      wechatContextToken: "ctx-1",
      mode: "read_only",
      history: [],
      lastRun: null,
    });

    const second = await upsertSession(tempRoot, "user@im.wechat", {
      history: [{ role: "user", text: "hello", ts: 1 }],
      lastRun: {
        status: "ok",
        startedAt: 10,
        finishedAt: 11,
        summary: "done",
      },
    });

    expect(second).toEqual({
      peerId: "user@im.wechat",
      wechatContextToken: "ctx-1",
      mode: "read_only",
      history: [{ role: "user", text: "hello", ts: 1 }],
      lastRun: {
        status: "ok",
        startedAt: 10,
        finishedAt: 11,
        summary: "done",
      },
    });

    await expect(loadSession(tempRoot, "user@im.wechat")).resolves.toEqual(
      second,
    );
  });
});
