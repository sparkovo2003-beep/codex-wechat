import type { HistoryEntry } from "../session/types.js";

const MAX_HISTORY_ENTRIES = 8;

function isDiagnosticAssistantEntry(entry: HistoryEntry): boolean {
  if (entry.role !== "assistant") {
    return false;
  }

  const text = entry.text.toLowerCase();
  return text.includes("[stderr]") || text.includes("tokens used");
}

export function buildReadOnlyPrompt(
  history: HistoryEntry[],
  input: string,
): string {
  const preamble = [
    "You are Codex CLI running in read-only mode.",
    "You may inspect files and directory structure in the current workdir.",
    "You may run read-only commands when needed for analysis.",
    "Do not ask the user to paste directory listings if you can inspect the workspace directly.",
    "Do not run commands that modify files, install dependencies, or change environment state.",
    "Do not modify files.",
    "Do not install dependencies.",
    "Only analyze the request and answer with plain text.",
  ].join("\n");

  const transcript = history
    .filter((entry) => !isDiagnosticAssistantEntry(entry))
    .slice(-MAX_HISTORY_ENTRIES)
    .map((entry) => `${entry.role.toUpperCase()}: ${entry.text}`)
    .join("\n\n");

  return [preamble, transcript, `USER: ${input}`].filter(Boolean).join("\n\n");
}
