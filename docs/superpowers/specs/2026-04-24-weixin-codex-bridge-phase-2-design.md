# Weixin Codex Bridge Phase 2 Design

Date: 2026-04-24
Status: Draft for review

## Goal

Extend the current Weixin-to-Codex bridge with a controllable runtime layer that makes real conversations debuggable and tunable without weakening the safety model.

This phase adds:

- real `sendTyping` integration
- structured Codex runner configuration with global defaults and per-contact overrides
- Weixin command handling for runner tuning
- better runner observability for stdout, stderr, exit codes, timeout, and retries

## Scope

In scope:

- global default runner settings from environment
- per-contact runner overrides persisted in session state
- explicit slash commands for runner configuration
- a small set of natural-language aliases
- best-effort typing start/stop around normal Codex runs
- controlled mapping from structured settings to Codex CLI arguments
- retry policy and logging for transient runner failures

Out of scope for this phase:

- arbitrary CLI argument passthrough
- true write-enabled execution
- image and file send support
- generic natural-language command understanding
- multi-account routing

## Problem Statement

The current bridge can log in and poll Weixin, but once a contact sends a message there is not enough control or visibility around the local Codex invocation.

Operationally this creates three problems:

1. it is hard to tell whether the failure is in long-poll ingress, router dispatch, Codex startup, or Weixin send
2. there is no safe way to tune the runner per contact while actively testing
3. the Weixin UX is flat because typing state is not reflected during long-running local analysis

Phase 2 addresses those gaps without changing the core PoC constraints: one account, text-first, shared workdir, and default read-only mode.

## Recommended Approach

Introduce a structured runner configuration model and a command layer ahead of normal message routing.

Key idea:

- every contact session already owns local state
- add a `runnerConfig` override object to that state
- resolve effective runner settings as `global defaults + contact overrides`
- convert only approved fields into Codex CLI arguments
- treat control commands as router-level messages that never invoke Codex

This keeps the safety boundary narrow. The user may influence the runner, but only through a small validated surface area instead of arbitrary CLI strings.

## Architecture Changes

### 1. RunnerConfig

Add a dedicated module to own all runner tunables.

Responsibilities:

- define the allowed settings
- validate environment defaults
- validate per-contact overrides
- merge defaults with overrides
- map the effective configuration into CLI arguments

Allowed fields in this phase:

- `profile`
- `model`
- `timeoutMs`
- `verbosity`

No other dynamic fields are accepted.

### 2. CommandParser

Add a parser that classifies inbound text as either:

- control command
- natural-language alias for a control command
- normal user message

Responsibilities:

- parse slash commands deterministically
- recognize a small number of natural-language aliases
- reject invalid commands with explicit user-facing errors
- avoid false positives for ordinary chat

### 3. Router Enhancements

The router becomes a two-lane dispatcher:

1. control lane
2. normal Codex lane

Responsibilities:

- inspect inbound text before queueing a Codex run
- if the message is a control command, update session state and reply immediately
- if the message is normal text, resolve effective runner settings and pass them to the runner
- keep existing per-contact serialization behavior

### 4. TypingController

Upgrade the current typing wrapper to a real Weixin integration.

Responsibilities:

- optionally discover typing support through `getconfig`
- start typing before a normal Codex run
- refresh or stop typing when the run ends
- log typing failures without breaking the main reply path

### 5. Runner Observability

Expand the current runner from "spawn and collect text" to "spawn and report what happened".

Responsibilities:

- log effective runner settings at start
- log command, exit code, timeout, and retry attempts
- capture stderr distinctly from stdout
- preserve user-facing error mapping without hiding root-cause details from the terminal

## Session Model Changes

Extend the persisted session shape with a runner override object.

Suggested shape:

```json
{
  "peerId": "xxx@im.wechat",
  "wechatContextToken": "opaque-token",
  "mode": "read_only",
  "runnerConfig": {
    "profile": "default",
    "model": "gpt-5.4-mini",
    "timeoutMs": 120000,
    "verbosity": "medium"
  },
  "history": [],
  "lastRun": null
}
```

Rules:

- `runnerConfig` in session state is an override object, not the complete effective config
- absent fields fall back to global defaults
- `/runner reset` clears the session override object
- these overrides apply only to the current contact

## Global Configuration Model

Add environment-backed defaults for the runner:

- `CODEX_PROFILE`
- `CODEX_MODEL`
- `CODEX_TIMEOUT_MS`
- `CODEX_VERBOSITY`

Rules:

- all are optional except `CODEX_TIMEOUT_MS`, which keeps a default if omitted
- invalid values fail fast at process startup
- session overrides may replace only whitelisted fields

## Effective Runner Resolution

Runner settings are resolved in this order:

1. built-in defaults
2. environment defaults
3. per-contact session overrides

Example:

- process default model: unset
- environment model: `gpt-5.4-mini`
- contact override model: `gpt-5.4`
- effective model for that contact: `gpt-5.4`

This resolution happens once per normal inbound message immediately before invoking Codex.

## Command Grammar

### Explicit Slash Commands

Supported commands:

- `/runner show`
- `/runner model <name>`
- `/runner profile <name>`
- `/runner timeout <ms>`
- `/runner verbosity low|medium|high`
- `/runner reset`
- `/mode read-only`
- `/mode execute`

Behavior:

- `/runner show` replies with the effective runner config for that contact
- `/runner model ...` updates only the session override field
- `/runner profile ...` updates only the session override field
- `/runner timeout ...` requires a positive integer in milliseconds
- `/runner verbosity ...` accepts only `low`, `medium`, or `high`
- `/runner reset` removes all session runner overrides
- `/mode read-only` explicitly sets the session mode back to `read_only`
- `/mode execute` does not enable execution in this phase; it replies with a not-enabled message

### Natural-Language Aliases

Support a narrow alias set only:

- "show current runner config"
- "switch to gpt-5.4-mini"
- "switch to default profile"
- "set timeout to 180 seconds"
- "be more detailed"
- "be more concise"

Rules:

- aliases are matched with simple deterministic patterns
- if no alias matches confidently, the message is treated as normal chat
- there is no generic intent classification in this phase

## Typing Flow

For normal chat messages:

1. router resolves effective runner config
2. typing controller checks whether typing is supported
3. typing starts before the Codex run
4. typing stops after success, error, or timeout

For control commands:

- do not send typing
- reply immediately with the command result

Failure rules:

- typing failures are logged
- typing failures do not fail the user request

## Codex CLI Mapping

The bridge must not accept arbitrary CLI fragments from Weixin chat.

Instead it maps structured fields into a controlled command line.

Example mapping strategy:

- base executable: `CODEX_BIN`
- base static args from environment: trusted process-level defaults
- dynamic profile: translated to one controlled flag
- dynamic model: translated to one controlled flag
- dynamic verbosity: translated to one controlled flag
- dynamic timeout: enforced both in the bridge timer and, if supported, in CLI args

If a configured field cannot be represented safely in the current CLI contract, the bridge should ignore that specific dynamic mapping and log the limitation instead of inventing a free-form passthrough.

## Retry Policy

Retries are allowed only for runner startup and execution failures that appear transient.

Initial policy:

- no retries for validation errors
- no retries for explicit non-zero exits that indicate user or prompt failure
- one retry for startup-level failures such as spawn or transient process launch errors
- no retries after timeout in this phase

Every retry attempt must be logged with:

- peer ID
- effective runner config
- attempt number
- failure reason

## Logging And Observability

Add terminal-visible logs at these points:

- inbound message classification: command vs normal
- effective runner config before launch
- Codex child process spawn
- stdout chunk receipt count and byte count
- stderr receipt
- exit code
- timeout
- retry attempt
- outbound Weixin send failure
- typing start and stop failures

Logs should be structured and concise. They must help answer:

- did Weixin polling receive the message?
- was it parsed as a command or normal chat?
- did Codex start?
- did Codex emit stdout or stderr?
- did Weixin send the reply?

## Error Handling

Command path:

- invalid command syntax returns a short usage message
- invalid values return a precise validation error

Normal message path:

- startup failure returns a user-facing "Codex CLI failed to start" message
- timeout returns the existing timeout message
- non-zero exits return a generic failure message to Weixin and detailed stderr to logs
- outbound Weixin send failures are logged and do not corrupt session history

## Testing Strategy

Add or extend tests for:

- env parsing of new global runner defaults
- runner-config merge precedence and validation
- command parsing for valid, invalid, and non-command cases
- natural-language aliases with false-positive protection
- router behavior for command messages
- router behavior for normal messages with effective runner settings
- typing lifecycle success and typing failure isolation
- runner logging/retry behavior and CLI argument mapping

## Rollout Order

Implement in this order:

1. runner config model and env defaults
2. command parsing and session persistence
3. router command lane and effective-config resolution
4. real typing integration
5. enhanced runner logging and retry behavior

This order gives earlier tasks stable boundaries and keeps live debugging useful throughout implementation.

## Risks

- the current Codex CLI interface may not support every desired structured field directly
- natural-language aliases may overmatch if the patterns are too broad
- Weixin typing support may vary by account or endpoint config
- more logging improves debugging but may expose too much prompt text if not scoped carefully

## Mitigations

- keep the dynamic field set small and explicit
- prefer slash commands over aliases whenever there is ambiguity
- make typing best-effort and non-blocking
- log metadata and stderr summaries, not entire conversation payloads by default
