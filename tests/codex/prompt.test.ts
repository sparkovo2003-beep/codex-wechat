import { describe, expect, it } from "vitest";

import { buildReadOnlyPrompt } from "../../src/codex/prompt.js";

describe("buildReadOnlyPrompt", () => {
  it("allows read-only workspace inspection while prohibiting mutations", () => {
    const prompt = buildReadOnlyPrompt([], "explain the current project structure");

    expect(prompt).toContain("You may inspect files and directory structure");
    expect(prompt).toContain("You may run read-only commands");
    expect(prompt).toContain("Do not ask the user to paste directory listings");
    expect(prompt).toContain("Do not modify files");
    expect(prompt).toContain("Do not install dependencies");
  });

  it("filters diagnostic assistant history before building the prompt", () => {
    const prompt = buildReadOnlyPrompt(
      [
        { role: "user", text: "first", ts: 1 },
        { role: "assistant", text: "[stderr]\nboom", ts: 2 },
        { role: "assistant", text: "tokens used\n123", ts: 3 },
        { role: "assistant", text: "useful answer", ts: 4 },
      ],
      "next",
    );

    expect(prompt).toContain("USER: first");
    expect(prompt).toContain("ASSISTANT: useful answer");
    expect(prompt).not.toContain("[stderr]");
    expect(prompt).not.toContain("tokens used");
  });

  it("builds an execute-mode prompt that allows workspace changes", () => {
    const prompt = buildReadOnlyPrompt([], "create a summary file", "execute");

    expect(prompt).toContain("You are Codex CLI running in execute mode.");
    expect(prompt).toContain("You may inspect files and directory structure");
    expect(prompt).toContain("You may run commands and modify files inside the current workdir");
    expect(prompt).not.toContain("Do not modify files.");
  });
});
