import { spawn } from "node:child_process";

import { buildReadOnlyPrompt } from "./prompt.js";

import type { HistoryEntry } from "../session/types.js";
import type { EffectiveRunnerConfig } from "./runner-config.js";

export type RunOnceArgs = {
  peerId: string;
  workdir: string;
  mode: "read_only";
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

export async function runCodexOnce(args: RunOnceArgs): Promise<RunOnceResult> {
  const prompt = buildReadOnlyPrompt(args.history, args.input);
  const bin = args.codexBin ?? "codex";
  const cmdArgs = [...(args.codexArgs ?? ["exec"]), prompt];
  const timeoutMs = args.timeoutMs ?? 120000;

  return new Promise<RunOnceResult>((resolve, reject) => {
    const child = spawn(bin, cmdArgs, {
      cwd: args.workdir || process.cwd(),
      stdio: ["ignore", "pipe", "pipe"],
      windowsHide: true,
    });

    let finalText = "";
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
      finalText += text;
      streamWork = streamWork.then(() => Promise.resolve(args.onChunk(text)));
      streamWork.catch((error) => {
        fail(error);
      });
    });

    child.stderr?.setEncoding("utf8");
    child.stderr?.on("data", (chunk: string | Buffer) => {
      const text = typeof chunk === "string" ? chunk : chunk.toString("utf8");
      finalText += `\n[stderr]\n${text}`;
    });

    child.on("error", (error) => {
      fail(error);
    });

    child.on("close", (code) => {
      streamWork
        .then(() => {
          if (timedOut) {
            finish({ status: "timeout", finalText: finalText.trim() });
            return;
          }

          if (code === 0) {
            finish({ status: "ok", finalText: finalText.trim() });
            return;
          }

          finish({ status: "error", finalText: finalText.trim() });
        })
        .catch((error) => {
          fail(error);
        });
    });
  });
}
