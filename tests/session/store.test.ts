import { mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";

import { afterEach, describe, expect, it } from "vitest";

import { loadSession, saveSession } from "../../src/session/store.js";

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
});
