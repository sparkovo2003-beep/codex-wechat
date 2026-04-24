import { describe, expect, it, vi } from "vitest";

import { createTypingController } from "../../src/app/typing.js";

describe("createTypingController", () => {
  it("starts and stops typing around a successful run", async () => {
    const sendTyping = vi.fn().mockResolvedValue(undefined);
    const isTypingSupported = vi.fn().mockResolvedValue(true);
    const controller = createTypingController({
      isTypingSupported: async (...args) => isTypingSupported(...args),
      sendTyping: async (...args) => sendTyping(...args),
    });

    await controller.withTyping("user@im.wechat", "ctx-1", async () => "ok");

    expect(isTypingSupported).toHaveBeenCalledWith("user@im.wechat", "ctx-1");
    expect(sendTyping).toHaveBeenNthCalledWith(
      1,
      "user@im.wechat",
      "Typing",
      "ctx-1",
    );
    expect(sendTyping).toHaveBeenNthCalledWith(
      2,
      "user@im.wechat",
      "Cancel",
      "ctx-1",
    );
  });

  it("does not fail the wrapped run when typing is unavailable", async () => {
    const isTypingSupported = vi.fn().mockResolvedValue(false);
    const controller = createTypingController({
      isTypingSupported: async (...args) => isTypingSupported(...args),
      sendTyping: async () => {
        throw new Error("should not run");
      },
    });

    await expect(
      controller.withTyping("user@im.wechat", "ctx-1", async () => "ok"),
    ).resolves.toBe("ok");
    expect(isTypingSupported).toHaveBeenCalledWith("user@im.wechat", "ctx-1");
  });
});
