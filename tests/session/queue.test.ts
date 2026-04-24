import { describe, expect, it } from "vitest";

import ContactQueue from "../../src/session/queue.js";

describe("contact queue", () => {
  it("drains queued messages per contact in order", () => {
    const queue = new ContactQueue();

    queue.enqueue("user@im.wechat", "one");
    queue.enqueue("user@im.wechat", "two");

    expect(queue.drain("user@im.wechat")).toBe("one\n\ntwo");
  });
});
