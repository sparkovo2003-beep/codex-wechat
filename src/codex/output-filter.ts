function normalizeVisibleText(lines: string[]): string {
  const normalized: string[] = [];
  let previousWasBlank = false;

  for (const line of lines) {
    const trimmedEnd = line.replace(/[ \t]+$/g, "");
    const isBlank = trimmedEnd.trim() === "";

    if (isBlank) {
      if (!previousWasBlank && normalized.length > 0) {
        normalized.push("");
      }
      previousWasBlank = true;
      continue;
    }

    normalized.push(trimmedEnd);
    previousWasBlank = false;
  }

  while (normalized[0] === "") {
    normalized.shift();
  }

  while (normalized.at(-1) === "") {
    normalized.pop();
  }

  return normalized.join("\n");
}

function isCommandDetailLine(line: string): boolean {
  const trimmed = line.trim();
  return (
    trimmed.startsWith('"') ||
    /^[A-Za-z]:\\/.test(trimmed) ||
    trimmed.startsWith("powershell") ||
    trimmed.startsWith("cmd ") ||
    trimmed.startsWith("bash ") ||
    trimmed.startsWith("sh ")
  );
}

export function sanitizeVisibleCodexOutput(text: string): string {
  const visibleLines: string[] = [];
  let skipNextExecDetail = false;
  let skipCommandOutput = false;
  let skipTokenCount = false;

  for (const rawLine of text.split(/\r?\n/)) {
    const trimmed = rawLine.trim();

    if (skipTokenCount) {
      skipTokenCount = false;
      if (/^[\d,\s]+$/.test(trimmed)) {
        continue;
      }
    }

    if (skipNextExecDetail) {
      skipNextExecDetail = false;
      if (trimmed && isCommandDetailLine(rawLine)) {
        continue;
      }
    }

    if (skipCommandOutput) {
      if (!trimmed) {
        skipCommandOutput = false;
      }
      continue;
    }

    if (!trimmed) {
      visibleLines.push("");
      continue;
    }

    if (trimmed === "codex") {
      continue;
    }

    if (trimmed === "exec") {
      skipNextExecDetail = true;
      continue;
    }

    if (trimmed.startsWith("exec ")) {
      continue;
    }

    if (/^succeeded in \d+ms:/i.test(trimmed)) {
      skipCommandOutput = true;
      continue;
    }

    if (trimmed === "tokens used") {
      skipTokenCount = true;
      continue;
    }

    visibleLines.push(rawLine);
  }

  return normalizeVisibleText(visibleLines);
}
