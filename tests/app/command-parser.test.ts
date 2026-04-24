import { describe, expect, it } from "vitest";

import { parseInboundText } from "../../src/app/command-parser.js";

describe("parseInboundText", () => {
  it("parses slash commands deterministically", () => {
    expect(parseInboundText("/runner model gpt-5.4-mini")).toEqual({
      kind: "command",
      command: { type: "runner_set_model", value: "gpt-5.4-mini" },
    });
  });

  it("parses timeout aliases conservatively", () => {
    expect(parseInboundText("set timeout to 180 seconds")).toEqual({
      kind: "command",
      command: { type: "runner_set_timeout", value: 180000 },
    });
  });

  it("does not treat ordinary chat as a command", () => {
    expect(parseInboundText("please explain this file")).toEqual({
      kind: "message",
      text: "please explain this file",
    });
  });

  it("returns an invalid command result for bad slash syntax", () => {
    expect(parseInboundText("/runner timeout nope")).toEqual({
      kind: "invalid_command",
      message: "timeout must be a positive integer in milliseconds",
    });
  });
});
