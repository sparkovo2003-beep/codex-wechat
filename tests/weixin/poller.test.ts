import { describe, expect, it } from "vitest";

import nextTextMessage from "../../src/weixin/poller.js";

describe("weixin poller", () => {
  it("extracts direct text message and keeps context token", () => {
    expect(
      nextTextMessage({
        msgs: [
          {
            from_user_id: "user@im.wechat",
            context_token: "ctx-1",
            item_list: [{ type: 1, text_item: { text: "hello" } }],
          },
        ],
        get_updates_buf: "buf-1",
      }),
    ).toEqual({
      peerId: "user@im.wechat",
      text: "hello",
      contextToken: "ctx-1",
      nextBuf: "buf-1",
    });
  });
});
