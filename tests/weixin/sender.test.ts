import { afterEach, describe, expect, it, vi } from "vitest";

import { sendTyping } from "../../src/weixin/sender.js";

describe("sendTyping", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("posts typing state with the current context token", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({}),
    });
    vi.stubGlobal("fetch", fetchMock);

    await sendTyping(
      {
        apiBaseUrl: "https://ilinkai.weixin.qq.com",
        botToken: "token-1",
      },
      "user@im.wechat",
      "Typing",
      "ctx-1",
    );

    expect(fetchMock).toHaveBeenCalledWith(
      "https://ilinkai.weixin.qq.com/ilink/bot/sendtyping",
      expect.objectContaining({
        method: "POST",
      }),
    );
  });
});
