# Weixin Codex Bridge Phase 2 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add real Weixin typing support, a tunable but whitelisted Codex runner configuration layer, contact-local runner override commands, and better runner observability without weakening the default read-only safety model.

**Architecture:** Phase 2 adds a structured runner-config layer between environment/session state and the Codex CLI, plus a command parser in front of the normal router flow. Normal chat resolves effective runner settings and uses best-effort typing; command chat updates session overrides and replies immediately without invoking Codex.

**Tech Stack:** Node.js 22+, TypeScript, Vitest, built-in `fetch`, built-in `child_process`, `zod`

---

## File Structure

- `src/config/env.ts`
  Extend environment parsing with global runner defaults.
- `src/session/types.ts`
  Add persisted session fields for runner overrides.
- `src/codex/runner-config.ts`
  Define allowed runner fields, merge precedence, validation, and CLI argument mapping.
- `src/app/command-parser.ts`
  Parse slash commands and a small set of natural-language aliases.
- `src/weixin/types.ts`
  Add typing-related protocol types.
- `src/weixin/api.ts`
  Add `getconfig` and `sendtyping` calls.
- `src/weixin/sender.ts`
  Add best-effort typing helpers.
- `src/app/typing.ts`
  Replace the placeholder wrapper with a typing controller.
- `src/app/router.ts`
  Add command lane, effective runner resolution, and typing integration.
- `src/codex/runner.ts`
  Add runner-config-driven CLI mapping, structured logging, and one retry for startup failures.
- `src/index.ts`
  Wire runner defaults and typing dependencies into the router.
- `tests/config/env.test.ts`
  Extend env coverage for new defaults.
- `tests/codex/runner-config.test.ts`
  Cover merge precedence, validation, and CLI argument mapping.
- `tests/app/command-parser.test.ts`
  Cover slash commands, aliases, and false-positive protection.
- `tests/weixin/sender.test.ts`
  Cover outbound typing calls.
- `tests/app/typing.test.ts`
  Cover typing lifecycle and typing failure isolation.
- `tests/app/router.test.ts`
  Cover command routing, override persistence, and effective runner resolution.
- `tests/codex/runner.test.ts`
  Cover dynamic CLI args, retry behavior, and observability-sensitive outcomes.
- `tests/index.test.ts`
  Cover phase 2 wiring from env to router and runner.

### Task 1: Add global and per-contact runner configuration

**Files:**
- Modify: `src/config/env.ts`
- Modify: `src/session/types.ts`
- Create: `src/codex/runner-config.ts`
- Modify: `tests/config/env.test.ts`
- Create: `tests/codex/runner-config.test.ts`

- [ ] **Step 1: Write the failing env and runner-config tests**

Create `tests/codex/runner-config.test.ts`:

```ts
import { describe, expect, it } from "vitest";

import {
  resolveRunnerConfig,
  toCodexDynamicArgs,
  validateRunnerOverrides,
} from "../../src/codex/runner-config.js";

describe("resolveRunnerConfig", () => {
  it("prefers per-contact overrides over environment defaults", () => {
    const effective = resolveRunnerConfig(
      {
        profile: "default",
        model: "gpt-5.4-mini",
        timeoutMs: 120000,
        verbosity: "medium",
      },
      {
        model: "gpt-5.4",
        verbosity: "high",
      },
    );

    expect(effective).toEqual({
      profile: "default",
      model: "gpt-5.4",
      timeoutMs: 120000,
      verbosity: "high",
    });
  });

  it("rejects invalid override values", () => {
    expect(() =>
      validateRunnerOverrides({ timeoutMs: 0 }),
    ).toThrow("timeoutMs must be a positive integer");
  });

  it("maps effective settings into controlled CLI args", () => {
    expect(
      toCodexDynamicArgs({
        profile: "default",
        model: "gpt-5.4-mini",
        timeoutMs: 180000,
        verbosity: "low",
      }),
    ).toEqual([
      "--profile",
      "default",
      "--model",
      "gpt-5.4-mini",
      "--verbosity",
      "low",
    ]);
  });
});
```

Update `tests/config/env.test.ts`:

```ts
import { describe, expect, it } from "vitest";

import { loadEnv } from "../../src/config/env.js";

describe("loadEnv", () => {
  it("parses the required environment variables", () => {
    const env = loadEnv({
      WORKDIR: "D:\\wechat-workdir",
      DATA_DIR: "D:\\wechat-data",
      WEIXIN_API_BASE: "https://ilinkai.weixin.qq.com",
      WEIXIN_CDN_BASE: "https://novac2c.cdn.weixin.qq.com/c2c",
      CODEX_BIN: "codex",
      CODEX_ARGS: "exec",
      CODEX_TIMEOUT_MS: "120000",
      CODEX_PROFILE: "default",
      CODEX_MODEL: "gpt-5.4-mini",
      CODEX_VERBOSITY: "medium",
    });

    expect(env.workdir).toBe("D:\\wechat-workdir");
    expect(env.dataDir).toBe("D:\\wechat-data");
    expect(env.codexArgs).toEqual(["exec"]);
    expect(env.codexTimeoutMs).toBe(120000);
    expect(env.codexProfile).toBe("default");
    expect(env.codexModel).toBe("gpt-5.4-mini");
    expect(env.codexVerbosity).toBe("medium");
  });
});
```

- [ ] **Step 2: Run the focused tests to verify they fail**

Run:

```bash
npm test -- --run tests/config/env.test.ts tests/codex/runner-config.test.ts
```

Expected:

```text
FAIL  Cannot find module '../../src/codex/runner-config.js'
```

- [ ] **Step 3: Implement the runner config model**

Update `src/session/types.ts`:

```ts
export type RunnerVerbosity = "low" | "medium" | "high";

export type RunnerOverrides = {
  profile?: string;
  model?: string;
  timeoutMs?: number;
  verbosity?: RunnerVerbosity;
};

export type SessionRecord = {
  peerId: string;
  wechatContextToken?: string;
  mode: "read_only";
  runnerConfig?: RunnerOverrides;
  history: HistoryEntry[];
  lastRun: {
    status: "ok" | "error" | "timeout";
    startedAt: number;
    finishedAt: number;
    summary: string;
  } | null;
};
```

Update `src/config/env.ts`:

```ts
import { z } from "zod";

const EnvSchema = z.object({
  WORKDIR: z.string().min(1),
  DATA_DIR: z.string().min(1),
  WEIXIN_API_BASE: z.string().url(),
  WEIXIN_CDN_BASE: z.string().url(),
  CODEX_BIN: z.string().min(1),
  CODEX_ARGS: z.string().default("exec"),
  CODEX_TIMEOUT_MS: z.coerce.number().int().positive().default(120000),
  CODEX_PROFILE: z.string().min(1).optional(),
  CODEX_MODEL: z.string().min(1).optional(),
  CODEX_VERBOSITY: z.enum(["low", "medium", "high"]).optional(),
});

export type AppEnv = {
  workdir: string;
  dataDir: string;
  weixinApiBase: string;
  weixinCdnBase: string;
  codexBin: string;
  codexArgs: string[];
  codexTimeoutMs: number;
  codexProfile?: string;
  codexModel?: string;
  codexVerbosity?: "low" | "medium" | "high";
};
```

Create `src/codex/runner-config.ts`:

```ts
import type { AppEnv } from "../config/env.js";
import type { RunnerOverrides, RunnerVerbosity } from "../session/types.js";

export type EffectiveRunnerConfig = {
  profile?: string;
  model?: string;
  timeoutMs: number;
  verbosity: RunnerVerbosity;
};

export function runnerDefaultsFromEnv(env: AppEnv): EffectiveRunnerConfig {
  return {
    profile: env.codexProfile,
    model: env.codexModel,
    timeoutMs: env.codexTimeoutMs,
    verbosity: env.codexVerbosity ?? "medium",
  };
}

export function validateRunnerOverrides(
  overrides: RunnerOverrides,
): RunnerOverrides {
  if (
    overrides.timeoutMs !== undefined &&
    (!Number.isInteger(overrides.timeoutMs) || overrides.timeoutMs <= 0)
  ) {
    throw new Error("timeoutMs must be a positive integer");
  }

  if (
    overrides.verbosity !== undefined &&
    !["low", "medium", "high"].includes(overrides.verbosity)
  ) {
    throw new Error("verbosity must be one of low, medium, or high");
  }

  return overrides;
}

export function resolveRunnerConfig(
  defaults: EffectiveRunnerConfig,
  overrides?: RunnerOverrides,
): EffectiveRunnerConfig {
  const safeOverrides = validateRunnerOverrides(overrides ?? {});
  return {
    profile: safeOverrides.profile ?? defaults.profile,
    model: safeOverrides.model ?? defaults.model,
    timeoutMs: safeOverrides.timeoutMs ?? defaults.timeoutMs,
    verbosity: safeOverrides.verbosity ?? defaults.verbosity,
  };
}

export function toCodexDynamicArgs(config: EffectiveRunnerConfig): string[] {
  const args: string[] = [];

  if (config.profile) {
    args.push("--profile", config.profile);
  }
  if (config.model) {
    args.push("--model", config.model);
  }
  args.push("--verbosity", config.verbosity);

  return args;
}
```

- [ ] **Step 4: Run the focused tests and typecheck**

Run:

```bash
npm test -- --run tests/config/env.test.ts tests/codex/runner-config.test.ts
npm run typecheck
```

Expected:

```text
PASS  tests/config/env.test.ts
PASS  tests/codex/runner-config.test.ts
Found 0 errors
```

- [ ] **Step 5: Commit**

Run:

```bash
git add src/config/env.ts src/session/types.ts src/codex/runner-config.ts tests/config/env.test.ts tests/codex/runner-config.test.ts
git commit -m "feat: add runner configuration model"
```

### Task 2: Add command parsing for slash commands and aliases

**Files:**
- Create: `src/app/command-parser.ts`
- Create: `tests/app/command-parser.test.ts`

- [ ] **Step 1: Write the failing command parser tests**

Create `tests/app/command-parser.test.ts`:

```ts
import { describe, expect, it } from "vitest";

import { parseInboundText } from "../../src/app/command-parser.js";

describe("parseInboundText", () => {
  it("parses slash commands deterministically", () => {
    expect(parseInboundText("/runner model gpt-5.4-mini")).toEqual({
      kind: "command",
      command: { type: "runner_set_model", value: "gpt-5.4-mini" },
    });
  });

  it("parses timeout aliases conservatively", () => {
    expect(parseInboundText("set timeout to 180 seconds")).toEqual({
      kind: "command",
      command: { type: "runner_set_timeout", value: 180000 },
    });
  });

  it("does not treat ordinary chat as a command", () => {
    expect(parseInboundText("please explain this file")).toEqual({
      kind: "message",
      text: "please explain this file",
    });
  });

  it("returns an invalid command result for bad slash syntax", () => {
    expect(parseInboundText("/runner timeout nope")).toEqual({
      kind: "invalid_command",
      message: "timeout must be a positive integer in milliseconds",
    });
  });
});
```

- [ ] **Step 2: Run the focused test to verify it fails**

Run:

```bash
npm test -- --run tests/app/command-parser.test.ts
```

Expected:

```text
FAIL  Cannot find module '../../src/app/command-parser.js'
```

- [ ] **Step 3: Implement the parser**

Create `src/app/command-parser.ts`:

```ts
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
        | { type: "mode_execute" };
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
```

- [ ] **Step 4: Run the focused test and typecheck**

Run:

```bash
npm test -- --run tests/app/command-parser.test.ts
npm run typecheck
```

Expected:

```text
PASS  tests/app/command-parser.test.ts
Found 0 errors
```

- [ ] **Step 5: Commit**

Run:

```bash
git add src/app/command-parser.ts tests/app/command-parser.test.ts
git commit -m "feat: add runner command parsing"
```

### Task 3: Add Weixin typing support and a real typing controller

**Files:**
- Modify: `src/weixin/types.ts`
- Modify: `src/weixin/api.ts`
- Modify: `src/weixin/sender.ts`
- Modify: `src/app/typing.ts`
- Create: `tests/weixin/sender.test.ts`
- Create: `tests/app/typing.test.ts`

- [ ] **Step 1: Write the failing typing tests**

Create `tests/weixin/sender.test.ts`:

```ts
import { describe, expect, it, vi } from "vitest";

import { sendTyping } from "../../src/weixin/sender.js";

describe("sendTyping", () => {
  it("posts typing state with the current context token", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({}),
    });
    vi.stubGlobal("fetch", fetchMock);

    await sendTyping(
      {
        apiBaseUrl: "https://ilinkai.weixin.qq.com",
        botToken: "token-1",
      },
      "user@im.wechat",
      "Typing",
      "ctx-1",
    );

    expect(fetchMock).toHaveBeenCalledWith(
      "https://ilinkai.weixin.qq.com/ilink/bot/sendtyping",
      expect.objectContaining({
        method: "POST",
      }),
    );
  });
});
```

Create `tests/app/typing.test.ts`:

```ts
import { describe, expect, it, vi } from "vitest";

import { createTypingController } from "../../src/app/typing.js";

describe("createTypingController", () => {
  it("starts and stops typing around a successful run", async () => {
    const sendTyping = vi.fn().mockResolvedValue(undefined);
    const controller = createTypingController({
      isTypingSupported: async () => true,
      sendTyping: async (...args) => sendTyping(...args),
    });

    await controller.withTyping("user@im.wechat", "ctx-1", async () => "ok");

    expect(sendTyping).toHaveBeenNthCalledWith(
      1,
      "user@im.wechat",
      "Typing",
      "ctx-1",
    );
    expect(sendTyping).toHaveBeenNthCalledWith(
      2,
      "user@im.wechat",
      "Cancel",
      "ctx-1",
    );
  });

  it("does not fail the wrapped run when typing is unavailable", async () => {
    const controller = createTypingController({
      isTypingSupported: async () => false,
      sendTyping: async () => {
        throw new Error("should not run");
      },
    });

    await expect(
      controller.withTyping("user@im.wechat", "ctx-1", async () => "ok"),
    ).resolves.toBe("ok");
  });
});
```

- [ ] **Step 2: Run the focused tests to verify they fail**

Run:

```bash
npm test -- --run tests/weixin/sender.test.ts tests/app/typing.test.ts
```

Expected:

```text
FAIL  sendTyping is not a function
FAIL  createTypingController is not a function
```

- [ ] **Step 3: Implement typing support**

Update `src/weixin/types.ts`:

```ts
export type GetConfigResponse = {
  send_typing_available?: boolean;
};
```

Update `src/weixin/api.ts`:

```ts
export function getConfig(opts: {
  apiBaseUrl: string;
  botToken?: string;
}): Promise<GetConfigResponse> {
  const url = new URL("/ilink/bot/getconfig", opts.apiBaseUrl);
  return postJson<GetConfigResponse>(
    url.toString(),
    { base_info: { channel_version: "0.1.0" } },
    authHeaders(opts.botToken),
  );
}

export function postTyping(
  opts: { apiBaseUrl: string; botToken?: string },
  peerId: string,
  command: "Typing" | "Cancel",
  contextToken?: string,
): Promise<Record<string, unknown>> {
  const url = new URL("/ilink/bot/sendtyping", opts.apiBaseUrl);
  return postJson<Record<string, unknown>>(
    url.toString(),
    {
      to_user_id: peerId,
      command,
      context_token: contextToken,
      base_info: { channel_version: "0.1.0" },
    },
    authHeaders(opts.botToken),
  );
}
```

Update `src/weixin/sender.ts`:

```ts
import { getConfig, postTyping } from "./api.js";

export async function isTypingSupported(opts: SendOptions): Promise<boolean> {
  const response = await getConfig(opts);
  return response.send_typing_available === true;
}

export async function sendTyping(
  opts: SendOptions,
  peerId: string,
  command: "Typing" | "Cancel",
  contextToken?: string,
): Promise<void> {
  await postTyping(opts, peerId, command, contextToken);
}
```

Replace `src/app/typing.ts`:

```ts
import { logger } from "../util/logger.js";

export function createTypingController(deps: {
  isTypingSupported: () => Promise<boolean>;
  sendTyping: (
    peerId: string,
    command: "Typing" | "Cancel",
    contextToken?: string,
  ) => Promise<void>;
}) {
  let supported: boolean | null = null;

  return {
    async withTyping<T>(
      peerId: string,
      contextToken: string | undefined,
      run: () => Promise<T>,
    ): Promise<T> {
      if (supported === null) {
        try {
          supported = await deps.isTypingSupported();
        } catch (error) {
          supported = false;
          logger.warn("typing_support_check_failed", {
            error: error instanceof Error ? error.message : String(error),
          });
        }
      }

      if (!supported) {
        return run();
      }

      try {
        await deps.sendTyping(peerId, "Typing", contextToken);
      } catch (error) {
        logger.warn("typing_start_failed", {
          peerId,
          error: error instanceof Error ? error.message : String(error),
        });
      }

      try {
        return await run();
      } finally {
        try {
          await deps.sendTyping(peerId, "Cancel", contextToken);
        } catch (error) {
          logger.warn("typing_stop_failed", {
            peerId,
            error: error instanceof Error ? error.message : String(error),
          });
        }
      }
    },
  };
}
```

- [ ] **Step 4: Run the focused tests and typecheck**

Run:

```bash
npm test -- --run tests/weixin/sender.test.ts tests/app/typing.test.ts
npm run typecheck
```

Expected:

```text
PASS  tests/weixin/sender.test.ts
PASS  tests/app/typing.test.ts
Found 0 errors
```

- [ ] **Step 5: Commit**

Run:

```bash
git add src/weixin/types.ts src/weixin/api.ts src/weixin/sender.ts src/app/typing.ts tests/weixin/sender.test.ts tests/app/typing.test.ts
git commit -m "feat: add weixin typing support"
```

### Task 4: Route control commands and apply per-contact runner overrides

**Files:**
- Modify: `src/app/router.ts`
- Modify: `tests/app/router.test.ts`

- [ ] **Step 1: Write the failing router tests for command handling**

Add these test blocks to `tests/app/router.test.ts`:

```ts
it("updates per-contact runner overrides without invoking Codex", async () => {
  const sent: string[] = [];
  const runCodex = vi.fn();
  const router = createRouter({
    dataDir: await makeDataDir(),
    runnerDefaults: {
      profile: "default",
      model: "gpt-5.4-mini",
      timeoutMs: 120000,
      verbosity: "medium",
    },
    typing: {
      withTyping: async (_peerId, _contextToken, run) => run(),
    },
    runCodex,
    sendText: async (_peerId, text) => {
      sent.push(text);
    },
  });

  await router.handleInbound({
    peerId: "user@im.wechat",
    text: "/runner model gpt-5.4",
    contextToken: "ctx-1",
    nextBuf: "buf-1",
  });

  expect(runCodex).not.toHaveBeenCalled();
  expect(sent[0]).toContain("model");
});

it("passes the effective runner config into Codex for normal chat", async () => {
  let capturedModel = "";
  const router = createRouter({
    dataDir: await makeDataDir(),
    runnerDefaults: {
      profile: "default",
      model: "gpt-5.4-mini",
      timeoutMs: 120000,
      verbosity: "medium",
    },
    typing: {
      withTyping: async (_peerId, _contextToken, run) => run(),
    },
    runCodex: async ({ runnerConfig, onChunk }) => {
      capturedModel = runnerConfig.model ?? "";
      await onChunk("ok");
      return { status: "ok", finalText: "ok" };
    },
    sendText: async () => {},
  });

  await router.handleInbound({
    peerId: "user@im.wechat",
    text: "/runner model gpt-5.4",
    contextToken: "ctx-1",
    nextBuf: "buf-1",
  });

  await router.handleInbound({
    peerId: "user@im.wechat",
    text: "explain this",
    contextToken: "ctx-2",
    nextBuf: "buf-2",
  });

  expect(capturedModel).toBe("gpt-5.4");
});
```

- [ ] **Step 2: Run the focused router test to verify it fails**

Run:

```bash
npm test -- --run tests/app/router.test.ts
```

Expected:

```text
FAIL  Property 'runnerDefaults' does not exist on type 'RouterDeps'
```

- [ ] **Step 3: Implement command routing and override persistence**

Update `src/app/router.ts`:

```ts
import { parseInboundText } from "./command-parser.js";
import { resolveRunnerConfig, validateRunnerOverrides } from "../codex/runner-config.js";

export type RouterDeps = {
  dataDir: string;
  runnerDefaults: {
    profile?: string;
    model?: string;
    timeoutMs: number;
    verbosity: "low" | "medium" | "high";
  };
  typing: {
    withTyping<T>(
      peerId: string,
      contextToken: string | undefined,
      run: () => Promise<T>,
    ): Promise<T>;
  };
  runCodex: (args: RunOnceArgs) => Promise<RunOnceResult>;
  sendText: (
    peerId: string,
    text: string,
    contextToken?: string,
  ) => Promise<void>;
};

async function applyCommand(
  dataDir: string,
  peerId: string,
  command: ReturnType<typeof parseInboundText> extends { kind: "command"; command: infer T } ? T : never,
): Promise<string> {
  const session = await upsertSession(dataDir, peerId, {});

  if (command.type === "runner_show") {
    const effective = resolveRunnerConfig(
      {
        profile: "default",
        model: undefined,
        timeoutMs: 120000,
        verbosity: "medium",
      },
      session.runnerConfig,
    );
    return JSON.stringify(effective);
  }

  if (command.type === "runner_reset") {
    await saveSession(dataDir, { ...session, runnerConfig: {} });
    return "runner config reset";
  }

  if (command.type === "mode_read_only") {
    await saveSession(dataDir, { ...session, mode: "read_only" });
    return "mode set to read_only";
  }

  if (command.type === "mode_execute") {
    return "execute mode is not enabled yet";
  }

  const nextOverrides = validateRunnerOverrides({
    ...(session.runnerConfig ?? {}),
    ...(command.type === "runner_set_model" ? { model: command.value } : {}),
    ...(command.type === "runner_set_profile" ? { profile: command.value } : {}),
    ...(command.type === "runner_set_timeout" ? { timeoutMs: command.value } : {}),
    ...(command.type === "runner_set_verbosity" ? { verbosity: command.value } : {}),
  });

  await saveSession(dataDir, { ...session, runnerConfig: nextOverrides });
  return "runner config updated";
}
```

Then, inside `handleInbound(...)`, add this flow before the normal Codex path:

```ts
const parsed = parseInboundText(message.text);

if (parsed.kind === "invalid_command") {
  await deps.sendText(message.peerId, parsed.message, message.contextToken);
  return;
}

if (parsed.kind === "command") {
  const reply = await applyCommand(deps.dataDir, message.peerId, parsed.command);
  await deps.sendText(message.peerId, reply, message.contextToken);
  return;
}
```

And replace the existing run call with the effective config and typing wrapper:

```ts
const effectiveRunnerConfig = resolveRunnerConfig(
  deps.runnerDefaults,
  session.runnerConfig,
);

const result = await deps.typing.withTyping(
  message.peerId,
  message.contextToken,
  () =>
    deps.runCodex({
      peerId: message.peerId,
      workdir: "",
      mode: session.mode,
      runnerConfig: effectiveRunnerConfig,
      history: session.history,
      input: parsed.text,
      onChunk: async (chunk) => {
        seenChunks.push(chunk);
        for (const item of chunkForWeixin(chunk)) {
          await deps.sendText(message.peerId, item, message.contextToken);
        }
      },
    }),
);
```

- [ ] **Step 4: Run the focused router test and typecheck**

Run:

```bash
npm test -- --run tests/app/router.test.ts
npm run typecheck
```

Expected:

```text
PASS  tests/app/router.test.ts
Found 0 errors
```

- [ ] **Step 5: Commit**

Run:

```bash
git add src/app/router.ts tests/app/router.test.ts
git commit -m "feat: route runner commands per contact"
```

### Task 5: Enhance the Codex runner and wire phase 2 through bootstrap

**Files:**
- Modify: `src/codex/runner.ts`
- Modify: `src/index.ts`
- Modify: `tests/codex/runner.test.ts`
- Modify: `tests/index.test.ts`

- [ ] **Step 1: Write the failing runner and wiring tests**

Add these test blocks to `tests/codex/runner.test.ts`:

```ts
it("adds controlled dynamic args before the prompt", async () => {
  let argv = "";

  const result = await runCodexOnce({
    peerId: "user@im.wechat",
    workdir: process.cwd(),
    mode: "read_only",
    runnerConfig: {
      profile: "default",
      model: "gpt-5.4-mini",
      timeoutMs: 120000,
      verbosity: "high",
    },
    history: [],
    input: "explain this",
    codexBin: process.execPath,
    codexArgs: [
      "-e",
      "process.stdout.write(process.argv.slice(1).join('|'));",
    ],
    onChunk: async (chunk) => {
      argv += chunk;
    },
  });

  expect(result.status).toBe("ok");
  expect(argv).toContain("--profile|default");
  expect(argv).toContain("--model|gpt-5.4-mini");
  expect(argv).toContain("--verbosity|high");
});
```

Add this assertion block to `tests/index.test.ts` after `capturedRouterDeps?.runCodex(...)`:

```ts
expect(runCodexOnce).toHaveBeenCalledWith(
  expect.objectContaining({
    runnerConfig: {
      profile: "default",
      model: "gpt-5.4-mini",
      timeoutMs: 120000,
      verbosity: "medium",
    },
  }),
);
```

- [ ] **Step 2: Run the focused tests to verify they fail**

Run:

```bash
npm test -- --run tests/codex/runner.test.ts tests/index.test.ts
```

Expected:

```text
FAIL  Property 'runnerConfig' does not exist on type 'RunOnceArgs'
```

- [ ] **Step 3: Implement runner mapping, logging, retry, and bootstrap wiring**

Update the `RunOnceArgs` shape in `src/codex/runner.ts`:

```ts
import { logger } from "../util/logger.js";
import { toCodexDynamicArgs } from "./runner-config.js";

export type RunOnceArgs = {
  peerId: string;
  workdir: string;
  mode: "read_only";
  runnerConfig: {
    profile?: string;
    model?: string;
    timeoutMs: number;
    verbosity: "low" | "medium" | "high";
  };
  history: HistoryEntry[];
  input: string;
  onChunk: (chunk: string) => Promise<void> | void;
  codexBin?: string;
  codexArgs?: string[];
  timeoutMs?: number;
};
```

Then build the command line from trusted base args plus dynamic args:

```ts
const prompt = buildReadOnlyPrompt(args.history, args.input);
const bin = args.codexBin ?? "codex";
const timeoutMs = args.timeoutMs ?? args.runnerConfig.timeoutMs;
const cmdArgs = [
  ...(args.codexArgs ?? ["exec"]),
  ...toCodexDynamicArgs(args.runnerConfig),
  prompt,
];
```

Add structured logging around spawn and close:

```ts
logger.info("codex_runner_start", {
  peerId: args.peerId,
  timeoutMs,
  profile: args.runnerConfig.profile ?? null,
  model: args.runnerConfig.model ?? null,
  verbosity: args.runnerConfig.verbosity,
});
```

Inside the `stderr` handler:

```ts
logger.warn("codex_runner_stderr", {
  peerId: args.peerId,
  bytes: text.length,
});
```

Inside the `close` handler:

```ts
logger.info("codex_runner_exit", {
  peerId: args.peerId,
  code: code ?? -1,
  timedOut,
});
```

Add one retry only for process-startup failures:

```ts
async function runWithRetry(args: RunOnceArgs): Promise<RunOnceResult> {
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
```

And export:

```ts
export async function runCodexOnce(args: RunOnceArgs): Promise<RunOnceResult> {
  return runWithRetry(args);
}
```

Update `src/index.ts` so router receives runner defaults and typing:

```ts
import { runnerDefaultsFromEnv } from "./codex/runner-config.js";
import { createTypingController } from "./app/typing.js";
import { isTypingSupported, sendText, sendTyping } from "./weixin/sender.js";
```

Inside `createMain(...)` after `auth` is ready:

```ts
const runnerDefaults = runnerDefaultsFromEnv(env);
const typing = createTypingController({
  isTypingSupported: () =>
    isTypingSupported({
      apiBaseUrl: auth.apiBaseUrl,
      botToken: auth.botToken,
    }),
  sendTyping: (peerId, command, contextToken) =>
    sendTyping(
      {
        apiBaseUrl: auth.apiBaseUrl,
        botToken: auth.botToken,
      },
      peerId,
      command,
      contextToken,
    ),
});
```

Pass both into `createRouter(...)`:

```ts
const router = deps.createRouter({
  dataDir: env.dataDir,
  runnerDefaults,
  typing,
  runCodex: (args) =>
    deps.runCodexOnce({
      ...args,
      workdir: env.workdir,
      codexBin: env.codexBin,
      codexArgs: env.codexArgs,
      timeoutMs: args.runnerConfig.timeoutMs,
    }),
  sendText: (peerId, text, contextToken) =>
    deps.sendText(
      {
        apiBaseUrl: auth.apiBaseUrl,
        botToken: auth.botToken,
      },
      peerId,
      text,
      contextToken,
    ),
});
```

- [ ] **Step 4: Run the full test suite and typecheck**

Run:

```bash
npm test
npm run typecheck
```

Expected:

```text
PASS  ... all tests
Found 0 errors
```

- [ ] **Step 5: Commit**

Run:

```bash
git add src/codex/runner.ts src/index.ts tests/codex/runner.test.ts tests/index.test.ts
git commit -m "feat: wire phase 2 runner controls"
```

## Self-Review

### Spec coverage

- Global default runner settings from environment: Task 1
- Per-contact runner overrides persisted in session state: Task 1 and Task 4
- Slash commands and natural-language aliases: Task 2
- Command messages bypass Codex and reply immediately: Task 4
- Real `sendTyping` integration: Task 3 and Task 4
- Controlled CLI mapping with no arbitrary passthrough: Task 1 and Task 5
- Better runner logging and startup retry: Task 5
- Bootstrap wiring from env/auth into router and runner: Task 5

### Placeholder scan

- No `TODO`, `TBD`, or deferred code placeholders remain in tasks.
- Every code-changing step includes exact file paths and concrete code.

### Type consistency

- `RunnerOverrides` is defined in `src/session/types.ts` and reused by `src/codex/runner-config.ts`.
- `RunOnceArgs` gains `runnerConfig` in Task 5 and Task 4 depends on that exact property name.
- `RouterDeps` gains `runnerDefaults` and `typing` in Task 4, and Task 5 wires those same property names from `src/index.ts`.

