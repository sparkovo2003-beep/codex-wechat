import { buildReadOnlyPrompt } from "./prompt.js";

import type { HistoryEntry } from "../session/types.js";

export type RunOnceArgs = {
  peerId: string;
  workdir: string;
  mode: "read_only";
  history: HistoryEntry[];
  input: string;
  onChunk: (chunk: string) => Promise<void>;
};

export type RunOnceResult = {
  status: "ok" | "error" | "timeout";
  finalText: string;
};

export async function runCodexOnce(args: RunOnceArgs): Promise<RunOnceResult> {
  const prompt = buildReadOnlyPrompt(args.history, args.input);

  await args.onChunk(`Stub response for ${args.peerId}\n\n${prompt}`);

  return {
    status: "ok",
    finalText: `Stub response for ${args.peerId}`,
  };
}
