import { afterEach, describe, expect, it, vi } from "vitest";

import { authHeaders, getConfig, getUpdates, postTyping } from "../../src/weixin/api.js";

describe("weixin api", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("builds ilink bot auth headers for gateway calls", () => {
    const headers = authHeaders("token-1") as Record<string, string>;

    expect(headers.AuthorizationType).toBe("ilink_bot_token");
    expect(headers.Authorization).toBe("Bearer token-1");
    expect(headers["X-WECHAT-UIN"]).toEqual(expect.any(String));
    const decoded = Buffer.from(headers["X-WECHAT-UIN"], "base64").toString("utf8");
    expect(decoded).toMatch(/^\d+$/);
  });

  it("throws when getupdates returns a gateway errcode", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        errcode: -14,
        errmsg: "session timeout",
      }),
    });
    vi.stubGlobal("fetch", fetchMock);

    await expect(
      getUpdates(
        {
          apiBaseUrl: "https://ilinkai.weixin.qq.com",
          botToken: "token-1",
        },
        "",
      ),
    ).rejects.toThrow("session timeout");
  });

  it("throws when a gateway response returns a non-zero ret", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        ret: -2,
        errmsg: "ilink_user_id required",
      }),
    });
    vi.stubGlobal("fetch", fetchMock);

    await expect(
      getUpdates(
        {
          apiBaseUrl: "https://ilinkai.weixin.qq.com",
          botToken: "token-1",
        },
        "",
      ),
    ).rejects.toThrow("ilink_user_id required");
  });

  it("sends ilink_user_id and context_token when fetching config", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ ret: 0, typing_ticket: "ticket-1" }),
    });
    vi.stubGlobal("fetch", fetchMock);

    await getConfig(
      {
        apiBaseUrl: "https://ilinkai.weixin.qq.com",
        botToken: "token-1",
      },
      "user@im.wechat",
      "ctx-1",
    );

    expect(fetchMock).toHaveBeenCalledWith(
      "https://ilinkai.weixin.qq.com/ilink/bot/getconfig",
      expect.objectContaining({
        method: "POST",
        body: JSON.stringify({
          ilink_user_id: "user@im.wechat",
          context_token: "ctx-1",
          base_info: {
            channel_version: "0.1.0",
          },
        }),
      }),
    );
  });

  it("sends the typing ticket and status code when posting typing", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ ret: 0 }),
    });
    vi.stubGlobal("fetch", fetchMock);

    await postTyping(
      {
        apiBaseUrl: "https://ilinkai.weixin.qq.com",
        botToken: "token-1",
      },
      "user@im.wechat",
      "ticket-1",
      1,
    );

    expect(fetchMock).toHaveBeenCalledWith(
      "https://ilinkai.weixin.qq.com/ilink/bot/sendtyping",
      expect.objectContaining({
        method: "POST",
        body: JSON.stringify({
          ilink_user_id: "user@im.wechat",
          typing_ticket: "ticket-1",
          status: 1,
          base_info: {
            channel_version: "0.1.0",
          },
        }),
      }),
    );
  });
});
