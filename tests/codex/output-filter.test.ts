import { describe, expect, it } from "vitest";

import { sanitizeVisibleCodexOutput } from "../../src/codex/output-filter.js";

describe("sanitizeVisibleCodexOutput", () => {
  it("drops Codex execution trace lines while keeping the user-facing answer", () => {
    const text = [
      "codex",
      "我先查看当前目录的文件结构，再把项目按目录和入口文件给你梳理成一份简明说明。",
      "",
      'exec',
      '"C:\\Windows\\System32\\WindowsPowerShell\\v1.0\\powershell.exe" -Command \'Get-ChildItem -Force\' in D:\\微信接入项目',
      "",
      "succeeded in 2563ms:",
      "Mode   Length Name",
      "d-----        src",
      "",
      "这个项目目前是一个很小的 TypeScript/Node.js 骨架。",
      "",
      "tokens used",
      "22,201",
    ].join("\n");

    expect(sanitizeVisibleCodexOutput(text)).toBe(
      [
        "我先查看当前目录的文件结构，再把项目按目录和入口文件给你梳理成一份简明说明。",
        "",
        "这个项目目前是一个很小的 TypeScript/Node.js 骨架。",
      ].join("\n"),
    );
  });

  it("returns an empty string when the text only contains internal trace lines", () => {
    const text = ["codex", "exec", "tokens used", "12,345"].join("\n");

    expect(sanitizeVisibleCodexOutput(text)).toBe("");
  });
});
