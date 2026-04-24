import { rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";

import { afterEach, describe, expect, it } from "vitest";

import { loadSavedAuth, saveAuth } from "../../src/weixin/auth.js";

const tempRoots: string[] = [];

afterEach(async () => {
  await Promise.all(
    tempRoots.splice(0).map((tempRoot) =>
      rm(tempRoot, { recursive: true, force: true }),
    ),
  );
});

describe("weixin auth persistence", () => {
  it("round-trips saved auth data exactly", async () => {
    const tempRoot = path.join(
      os.tmpdir(),
      `weixin-auth-test-${Date.now()}-${Math.random().toString(16).slice(2)}`,
    );
    tempRoots.push(tempRoot);

    const expected = {
      botToken: "token-1",
      accountId: "bot@im.bot",
      apiBaseUrl: "https://ilinkai.weixin.qq.com",
    };

    await saveAuth(tempRoot, expected);

    await expect(loadSavedAuth(tempRoot)).resolves.toEqual(expected);
  });
});
