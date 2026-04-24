import { describe, expect, it } from "vitest";

import ContactQueue from "../../src/session/queue.js";

describe("contact queue", () => {
  it("drains queued messages per contact in order", () => {
    const queue = new ContactQueue();

    queue.enqueue("user@im.wechat", "one");
    queue.enqueue("user@im.wechat", "two");

    expect(queue.drain("user@im.wechat")).toBe("one\n\ntwo");
  });

  it("enforces acquire and release exclusivity per peer", () => {
    const queue = new ContactQueue();

    expect(queue.acquire("user@im.wechat")).toBe(true);
    expect(queue.acquire("user@im.wechat")).toBe(false);
    expect(queue.acquire("other@im.wechat")).toBe(true);

    queue.release("user@im.wechat");

    expect(queue.acquire("user@im.wechat")).toBe(true);
  });
});
