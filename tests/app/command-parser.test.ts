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

  it("parses execution authorization commands", () => {
    expect(parseInboundText("/auth allow")).toEqual({
      kind: "command",
      command: { type: "auth_allow" },
    });

    expect(parseInboundText("/auth revoke")).toEqual({
      kind: "command",
      command: { type: "auth_revoke" },
    });
  });

  it("parses media send commands with the remaining text as the file path", () => {
    expect(parseInboundText("/send image D:\\tmp\\hello world.png")).toEqual({
      kind: "command",
      command: { type: "send_image", value: "D:\\tmp\\hello world.png" },
    });

    expect(parseInboundText("/send file docs\\spec.pdf")).toEqual({
      kind: "command",
      command: { type: "send_file", value: "docs\\spec.pdf" },
    });
  });
});
