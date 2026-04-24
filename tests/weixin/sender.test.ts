import { afterEach, describe, expect, it, vi } from "vitest";

import { sendText, sendTyping } from "../../src/weixin/sender.js";

describe("sendTyping", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("posts typing state with the current context token", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          ret: 0,
          send_typing_available: true,
          typing_ticket: "ticket-1",
        }),
      })
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({ ret: 0 }),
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

  it("posts the minimal text payload expected by the gateway", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({}),
    });
    vi.stubGlobal("fetch", fetchMock);

    await sendText(
      {
        apiBaseUrl: "https://ilinkai.weixin.qq.com",
        botToken: "token-1",
      },
      "user@im.wechat",
      "hello",
      "ctx-1",
    );

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];

    expect(url).toBe("https://ilinkai.weixin.qq.com/ilink/bot/sendmessage");
    expect(init.method).toBe("POST");
    const body = JSON.parse(String(init.body)) as {
      msg: {
        from_user_id: string;
        to_user_id: string;
        client_id: string;
        message_type: number;
        message_state: number;
        item_list: Array<{ type: number; text_item: { text: string } }>;
        context_token: string;
      };
      base_info: { channel_version: string };
    };

    expect(body.msg.from_user_id).toBe("");
    expect(body.msg.to_user_id).toBe("user@im.wechat");
    expect(body.msg.client_id).toEqual(expect.any(String));
    expect(body.msg.message_type).toBe(2);
    expect(body.msg.message_state).toBe(2);
    expect(body.msg.item_list).toEqual([{ type: 1, text_item: { text: "hello" } }]);
    expect(body.msg.context_token).toBe("ctx-1");
    expect(body.base_info).toEqual({ channel_version: "0.1.0" });
  });
});
