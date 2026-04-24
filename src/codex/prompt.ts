import type { HistoryEntry } from "../session/types.js";

export function buildReadOnlyPrompt(
  history: HistoryEntry[],
  input: string,
): string {
  const preamble = [
    "You are Codex CLI running in read-only mode.",
    "Do not execute commands.",
    "Do not modify files.",
    "Do not install dependencies.",
    "Only analyze the request and answer with plain text.",
  ].join("\n");

  const transcript = history
    .map((entry) => `${entry.role.toUpperCase()}: ${entry.text}`)
    .join("\n\n");

  return [preamble, transcript, `USER: ${input}`].filter(Boolean).join("\n\n");
}
