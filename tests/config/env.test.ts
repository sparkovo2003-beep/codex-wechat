import { describe, expect, it } from "vitest";

import { loadEnv } from "../../src/config/env.js";

describe("loadEnv", () => {
  it("parses the required environment variables", () => {
    const env = loadEnv({
      WORKDIR: "D:\\wechat-workdir",
      DATA_DIR: "D:\\wechat-data",
      WEIXIN_API_BASE: "https://ilinkai.weixin.qq.com",
      WEIXIN_CDN_BASE: "https://novac2c.cdn.weixin.qq.com/c2c",
      CODEX_BIN: "codex",
      CODEX_ARGS: "exec",
      CODEX_TIMEOUT_MS: "120000",
    });

    expect(env.workdir).toBe("D:\\wechat-workdir");
    expect(env.dataDir).toBe("D:\\wechat-data");
    expect(env.codexArgs).toEqual(["exec"]);
    expect(env.codexTimeoutMs).toBe(120000);
  });
});
