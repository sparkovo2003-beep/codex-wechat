import { describe, expect, it } from "vitest";

import chunkForWeixin from "../../src/codex/stream-parser.js";

describe("chunkForWeixin", () => {
  it("splits paragraphs into separate chunks when the soft limit is small", () => {
    expect(
      chunkForWeixin(
        "first paragraph\n\nsecond paragraph\n\nthird paragraph",
        20,
      ),
    ).toEqual(["first paragraph", "second paragraph", "third paragraph"]);
  });
});
