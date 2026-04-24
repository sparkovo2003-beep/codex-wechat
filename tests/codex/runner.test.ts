import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";

import { afterEach, describe, expect, it } from "vitest";

import { runCodexOnce } from "../../src/codex/runner.js";

const tempRoots: string[] = [];

afterEach(async () => {
  await Promise.all(
    tempRoots.splice(0).map((tempRoot) =>
      rm(tempRoot, { recursive: true, force: true }),
    ),
  );
});

describe("runCodexOnce", () => {
  it("streams stdout chunks and returns the trimmed final text", async () => {
    const seenChunks: string[] = [];

    const result = await runCodexOnce({
      peerId: "user@im.wechat",
      workdir: process.cwd(),
      mode: "read_only",
      history: [],
      input: "explain this",
      codexBin: process.execPath,
      codexArgs: [
        "-e",
        [
          "let prompt='';",
          "process.stdin.setEncoding('utf8');",
          "process.stdin.on('data', (chunk) => prompt += chunk);",
          "process.stdin.on('end', () => {",
          "  process.stdout.write('first chunk\\n\\n');",
          "  process.stdout.write(prompt);",
          "});",
        ].join(" "),
      ],
      onChunk: async (chunk) => {
        seenChunks.push(chunk);
      },
    });

    expect(result.status).toBe("ok");
    expect(result.finalText).toContain("first chunk");
    expect(result.finalText).toContain("USER: explain this");
    expect(seenChunks.join("")).toContain("USER: explain this");
  });

  it("captures stderr and returns error status for non-zero exits", async () => {
    const result = await runCodexOnce({
      peerId: "user@im.wechat",
      workdir: process.cwd(),
      mode: "read_only",
      history: [],
      input: "explain this",
      codexBin: process.execPath,
      codexArgs: [
        "-e",
        [
          "process.stdout.write('partial output\\n');",
          "process.stderr.write('boom\\n');",
          "process.exit(2);",
        ].join(" "),
      ],
      onChunk: async () => {},
    });

    expect(result.status).toBe("error");
    expect(result.finalText).toContain("partial output");
    expect(result.finalText).toContain("[stderr]");
    expect(result.finalText).toContain("boom");
  });

  it("keeps stderr out of the final text on successful runs", async () => {
    const result = await runCodexOnce({
      peerId: "user@im.wechat",
      workdir: process.cwd(),
      mode: "read_only",
      history: [],
      input: "explain this",
      codexBin: process.execPath,
      codexArgs: [
        "-e",
        [
          "process.stdout.write('plain answer\\n');",
          "process.stderr.write('diagnostic noise\\n');",
          "process.exit(0);",
        ].join(" "),
      ],
      onChunk: async () => {},
    });

    expect(result.status).toBe("ok");
    expect(result.finalText).toContain("plain answer");
    expect(result.finalText).not.toContain("diagnostic noise");
    expect(result.finalText).not.toContain("[stderr]");
  });

  it("returns timeout when the child process exceeds the deadline", async () => {
    const result = await runCodexOnce({
      peerId: "user@im.wechat",
      workdir: process.cwd(),
      mode: "read_only",
      history: [],
      input: "explain this",
      codexBin: process.execPath,
      codexArgs: [
        "-e",
        [
          "process.stdout.write('before timeout\\n', () => {",
          "  setInterval(() => {}, 1000);",
          "});",
        ].join(" "),
      ],
      timeoutMs: 50,
      onChunk: async () => {},
    });

    expect(result.status).toBe("timeout");
  });

  it("adds controlled dynamic args before the prompt", async () => {
    let argv = "";

    const result = await runCodexOnce({
      peerId: "user@im.wechat",
      workdir: process.cwd(),
      mode: "read_only",
      runnerConfig: {
        profile: "custom",
        model: "gpt-5.4-mini",
        timeoutMs: 120000,
        verbosity: "high",
      },
      history: [],
      input: "explain this",
      codexBin: process.execPath,
      codexArgs: [
        "-e",
        [
          "let prompt='';",
          "process.stdin.setEncoding('utf8');",
          "process.stdin.on('data', (chunk) => prompt += chunk);",
          "process.stdin.on('end', () => {",
          "  process.stdout.write(process.argv.slice(1).join('|'));",
          "  process.stdout.write('\\nPROMPT\\n');",
          "  process.stdout.write(prompt);",
          "});",
        ].join(" "),
        "--",
      ],
      onChunk: async (chunk) => {
        argv += chunk;
      },
    });

    expect(result.status).toBe("ok");
    expect(argv).toContain("--profile|custom");
    expect(argv).toContain("--model|gpt-5.4-mini");
    expect(argv).not.toContain("--verbosity");
    expect(argv).toContain("PROMPT");
    expect(argv).toContain("USER: explain this");
  });

  it("runs codex.cmd through the adjacent codex.js shim on Windows", async () => {
    if (process.platform !== "win32") {
      return;
    }

    const tempRoot = await mkdtemp(path.join(os.tmpdir(), "codex-runner-cmd-"));
    tempRoots.push(tempRoot);

    const binDir = tempRoot;
    const codexScript = path.join(
      binDir,
      "node_modules",
      "@openai",
      "codex",
      "bin",
      "codex.js",
    );
    await mkdir(path.dirname(codexScript), { recursive: true });
    await writeFile(path.join(binDir, "codex.cmd"), "@echo off\r\n", "utf8");
    await writeFile(
      codexScript,
      [
        "let prompt='';",
        "process.stdin.setEncoding('utf8');",
        "process.stdin.on('data', (chunk) => prompt += chunk);",
        "process.stdin.on('end', () => {",
        "  process.stdout.write(process.argv.slice(2).join('|'));",
        "  process.stdout.write('\\nPROMPT\\n');",
        "  process.stdout.write(prompt);",
        "  process.exit(0);",
        "});",
      ].join("\n"),
      "utf8",
    );

    let argv = "";
    const result = await runCodexOnce({
      peerId: "user@im.wechat",
      workdir: process.cwd(),
      mode: "read_only",
      runnerConfig: {
        profile: "default",
        model: "gpt-5.4-mini",
        timeoutMs: 120000,
        verbosity: "medium",
      },
      history: [],
      input: "hello",
      codexBin: path.join(binDir, "codex.cmd"),
      codexArgs: ["exec"],
      onChunk: async (chunk) => {
        argv += chunk;
      },
    });

    expect(result.status).toBe("ok");
    expect(argv).toContain("exec|--model|gpt-5.4-mini");
    expect(argv).toContain("PROMPT");
    expect(argv).toContain("USER: hello");
  });
});
