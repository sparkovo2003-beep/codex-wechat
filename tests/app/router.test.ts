import { describe, expect, it } from "vitest";

import createRouter from "../../src/app/router.js";

describe("router", () => {
  it("sends processing and final chunks for one inbound message", async () => {
    const sent: string[] = [];
    const router = createRouter({
      dataDir: "D:\\tmp",
      runCodex: async ({ onChunk }) => {
        await onChunk("first paragraph\n\nsecond paragraph");
        return {
          status: "ok",
          finalText: "first paragraph\n\nsecond paragraph",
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

    expect(sent[0]).toContain("Received");
    expect(sent.some((item) => item.includes("first paragraph"))).toBe(true);
  });
});
