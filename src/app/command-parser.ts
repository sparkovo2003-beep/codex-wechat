export type ParsedInboundText =
  | { kind: "message"; text: string }
  | { kind: "invalid_command"; message: string }
  | {
      kind: "command";
      command:
        | { type: "runner_show" }
        | { type: "runner_reset" }
        | { type: "runner_set_model"; value: string }
        | { type: "runner_set_profile"; value: string }
        | { type: "runner_set_timeout"; value: number }
        | { type: "runner_set_verbosity"; value: "low" | "medium" | "high" }
        | { type: "mode_read_only" }
        | { type: "mode_execute" }
        | { type: "auth_allow" }
        | { type: "auth_revoke" }
        | { type: "send_image"; value: string }
        | { type: "send_file"; value: string };
    };

function parseSlashCommand(input: string): ParsedInboundText | null {
  const parts = input.trim().split(/\s+/);

  if (parts[0] === "/runner" && parts[1] === "show" && parts.length === 2) {
    return { kind: "command", command: { type: "runner_show" } };
  }

  if (parts[0] === "/runner" && parts[1] === "reset" && parts.length === 2) {
    return { kind: "command", command: { type: "runner_reset" } };
  }

  if (parts[0] === "/runner" && parts[1] === "model" && parts[2]) {
    return {
      kind: "command",
      command: { type: "runner_set_model", value: parts.slice(2).join(" ") },
    };
  }

  if (parts[0] === "/runner" && parts[1] === "profile" && parts[2]) {
    return {
      kind: "command",
      command: { type: "runner_set_profile", value: parts.slice(2).join(" ") },
    };
  }

  if (parts[0] === "/runner" && parts[1] === "timeout") {
    const timeoutMs = Number(parts[2]);
    if (!Number.isInteger(timeoutMs) || timeoutMs <= 0) {
      return {
        kind: "invalid_command",
        message: "timeout must be a positive integer in milliseconds",
      };
    }

    return {
      kind: "command",
      command: { type: "runner_set_timeout", value: timeoutMs },
    };
  }

  if (parts[0] === "/runner" && parts[1] === "verbosity") {
    if (!["low", "medium", "high"].includes(parts[2] ?? "")) {
      return {
        kind: "invalid_command",
        message: "verbosity must be one of low, medium, or high",
      };
    }

    return {
      kind: "command",
      command: {
        type: "runner_set_verbosity",
        value: parts[2] as "low" | "medium" | "high",
      },
    };
  }

  if (input.trim() === "/mode read-only") {
    return { kind: "command", command: { type: "mode_read_only" } };
  }

  if (input.trim() === "/mode execute") {
    return { kind: "command", command: { type: "mode_execute" } };
  }

  if (input.trim() === "/auth allow") {
    return { kind: "command", command: { type: "auth_allow" } };
  }

  if (input.trim() === "/auth revoke") {
    return { kind: "command", command: { type: "auth_revoke" } };
  }

  if (input.startsWith("/send image ")) {
    const value = input.slice("/send image ".length).trim();
    return value
      ? { kind: "command", command: { type: "send_image", value } }
      : { kind: "invalid_command", message: "image path is required" };
  }

  if (input.startsWith("/send file ")) {
    const value = input.slice("/send file ".length).trim();
    return value
      ? { kind: "command", command: { type: "send_file", value } }
      : { kind: "invalid_command", message: "file path is required" };
  }

  return null;
}

function parseAlias(input: string): ParsedInboundText | null {
  const trimmed = input.trim().toLowerCase();

  if (trimmed === "show current runner config") {
    return { kind: "command", command: { type: "runner_show" } };
  }

  if (trimmed === "switch to default profile") {
    return {
      kind: "command",
      command: { type: "runner_set_profile", value: "default" },
    };
  }

  if (trimmed === "be more detailed") {
    return {
      kind: "command",
      command: { type: "runner_set_verbosity", value: "high" },
    };
  }

  if (trimmed === "be more concise") {
    return {
      kind: "command",
      command: { type: "runner_set_verbosity", value: "low" },
    };
  }

  const modelMatch = trimmed.match(/^switch to ([a-z0-9._-]+)$/);
  if (modelMatch) {
    return {
      kind: "command",
      command: { type: "runner_set_model", value: modelMatch[1] },
    };
  }

  const timeoutMatch = trimmed.match(/^set timeout to (\d+) seconds$/);
  if (timeoutMatch) {
    return {
      kind: "command",
      command: {
        type: "runner_set_timeout",
        value: Number(timeoutMatch[1]) * 1000,
      },
    };
  }

  return null;
}

export function parseInboundText(input: string): ParsedInboundText {
  return (
    parseSlashCommand(input) ??
    parseAlias(input) ?? {
      kind: "message",
      text: input,
    }
  );
}
