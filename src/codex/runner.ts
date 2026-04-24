import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import path from "node:path";

import { logger } from "../util/logger.js";
import { buildReadOnlyPrompt } from "./prompt.js";
import { toCodexDynamicArgs } from "./runner-config.js";

import type { HistoryEntry } from "../session/types.js";
import type { EffectiveRunnerConfig } from "./runner-config.js";

export type RunOnceArgs = {
  peerId: string;
  workdir: string;
  mode: "read_only" | "execute";
  runnerConfig?: EffectiveRunnerConfig;
  history: HistoryEntry[];
  input: string;
  onChunk: (chunk: string) => Promise<void> | void;
  codexBin?: string;
  codexArgs?: string[];
  timeoutMs?: number;
};

export type RunOnceResult = {
  status: "ok" | "error" | "timeout";
  finalText: string;
};

type SpawnPlan = {
  command: string;
  args: string[];
  shell: boolean;
};

function resolveSpawnPlan(bin: string, args: string[]): SpawnPlan {
  const ext = path.extname(bin).toLowerCase();
  const isCmdShim = process.platform === "win32" && [".cmd", ".bat"].includes(ext);

  if (isCmdShim && path.basename(bin).toLowerCase() === "codex.cmd") {
    const codexScript = path.join(
      path.dirname(bin),
      "node_modules",
      "@openai",
      "codex",
      "bin",
      "codex.js",
    );

    if (existsSync(codexScript)) {
      return {
        command: process.execPath,
        args: [codexScript, ...args],
        shell: false,
      };
    }
  }

  return {
    command: bin,
    args,
    shell: isCmdShim,
  };
}

function runChild(args: RunOnceArgs): Promise<RunOnceResult> {
  const prompt = buildReadOnlyPrompt(args.history, args.input, args.mode);
  const bin = args.codexBin ?? "codex";
  const timeoutMs = args.timeoutMs ?? args.runnerConfig?.timeoutMs ?? 120000;
  const cmdArgs = [
    ...(args.codexArgs ?? ["exec"]),
    ...(args.runnerConfig ? toCodexDynamicArgs(args.runnerConfig) : []),
  ];
  const spawnPlan = resolveSpawnPlan(bin, cmdArgs);

  logger.info("codex_runner_start", {
    peerId: args.peerId,
    timeoutMs,
    profile: args.runnerConfig?.profile ?? null,
    model: args.runnerConfig?.model ?? null,
    verbosity: args.runnerConfig?.verbosity ?? null,
    bin,
    useShell: spawnPlan.shell,
    command: spawnPlan.command,
  });

  if (args.runnerConfig?.verbosity) {
    logger.info("codex_runner_verbosity_ignored", {
      peerId: args.peerId,
      verbosity: args.runnerConfig.verbosity,
    });
  }

  return new Promise<RunOnceResult>((resolve, reject) => {
    const child = spawn(spawnPlan.command, spawnPlan.args, {
      cwd: args.workdir || process.cwd(),
      shell: spawnPlan.shell,
      stdio: ["pipe", "pipe", "pipe"],
      windowsHide: true,
    });

    let stdoutText = "";
    let stderrText = "";
    let timedOut = false;
    let settled = false;
    let streamWork = Promise.resolve();

    const timer = setTimeout(() => {
      timedOut = true;
      child.kill();
    }, timeoutMs);

    const finish = (result: RunOnceResult): void => {
      if (settled) {
        return;
      }

      settled = true;
      clearTimeout(timer);
      resolve(result);
    };

    const fail = (error: unknown): void => {
      if (settled) {
        return;
      }

      settled = true;
      clearTimeout(timer);
      child.kill();
      reject(error);
    };

    child.stdout?.setEncoding("utf8");
    child.stdout?.on("data", (chunk: string | Buffer) => {
      const text = typeof chunk === "string" ? chunk : chunk.toString("utf8");
      stdoutText += text;
      streamWork = streamWork.then(() => Promise.resolve(args.onChunk(text)));
      streamWork.catch((error) => {
        fail(error);
      });
    });

    child.stderr?.setEncoding("utf8");
    child.stderr?.on("data", (chunk: string | Buffer) => {
      const text = typeof chunk === "string" ? chunk : chunk.toString("utf8");
      stderrText += text;
      logger.warn("codex_runner_stderr", {
        peerId: args.peerId,
        bytes: text.length,
        preview: text.slice(0, 200),
      });
    });

    child.on("error", (error) => {
      fail(error);
    });

    child.stdin?.on("error", (error) => {
      fail(error);
    });

    child.stdin?.write(prompt);
    child.stdin?.end();

    child.on("close", (code) => {
      streamWork
        .then(() => {
          logger.info("codex_runner_exit", {
            peerId: args.peerId,
            code: code ?? -1,
            timedOut,
          });

          if (timedOut) {
            finish({
              status: "timeout",
              finalText: [stdoutText.trim(), stderrText.trim()]
                .filter(Boolean)
                .join("\n\n[stderr]\n"),
            });
            return;
          }

          if (code === 0) {
            finish({ status: "ok", finalText: stdoutText.trim() });
            return;
          }

          finish({
            status: "error",
            finalText: [stdoutText.trim(), stderrText.trim()]
              .filter(Boolean)
              .join("\n\n[stderr]\n"),
          });
        })
        .catch((error) => {
          fail(error);
        });
    });
  });
}

export async function runCodexOnce(args: RunOnceArgs): Promise<RunOnceResult> {
  try {
    return await runChild(args);
  } catch (error) {
    logger.warn("codex_runner_retry", {
      peerId: args.peerId,
      error: error instanceof Error ? error.message : String(error),
      attempt: 2,
    });

    return runChild(args);
  }
}
