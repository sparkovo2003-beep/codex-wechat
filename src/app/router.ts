import chunkForWeixin from "../codex/stream-parser.js";
import { sanitizeVisibleCodexOutput } from "../codex/output-filter.js";
import { parseInboundText } from "./command-parser.js";
import { resolveRunnerConfig, validateRunnerOverrides } from "../codex/runner-config.js";
import ContactQueue from "../session/queue.js";
import { loadSession, saveSession, upsertSession } from "../session/store.js";
import { errorMessage } from "./fault-guard.js";
import { logger } from "../util/logger.js";

import type { RunOnceArgs, RunOnceResult } from "../codex/runner.js";
import type { ParsedInboundText } from "./command-parser.js";
import type { EffectiveRunnerConfig } from "../codex/runner-config.js";
import type { InboundTextMessage } from "../weixin/poller.js";

type ParsedCommand = Extract<ParsedInboundText, { kind: "command" }>["command"];

export type RouterDeps = {
  dataDir: string;
  runnerDefaults: EffectiveRunnerConfig;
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
  sendMediaFile?: (
    peerId: string,
    kind: "image" | "file",
    filePath: string,
    contextToken?: string,
  ) => Promise<void>;
};

async function applyCommand(
  dataDir: string,
  peerId: string,
  defaults: EffectiveRunnerConfig,
  command: ParsedCommand,
): Promise<string> {
  const session = await upsertSession(dataDir, peerId, {});

  if (command.type === "runner_show") {
    const effective = resolveRunnerConfig(defaults, session.runnerConfig);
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
    if (!session.executionAuthorized) {
      return "execute mode requires explicit authorization first; send /auth allow to enable it for this contact";
    }

    await saveSession(dataDir, { ...session, mode: "execute" });
    return "mode set to execute";
  }

  if (command.type === "auth_allow") {
    await saveSession(dataDir, {
      ...session,
      executionAuthorized: true,
    });
    return "execution authorized for this contact";
  }

  if (command.type === "auth_revoke") {
    await saveSession(dataDir, {
      ...session,
      executionAuthorized: false,
      mode: "read_only",
    });
    return "execution authorization revoked; mode set to read_only";
  }

  const nextOverrides = validateRunnerOverrides({
    ...(session.runnerConfig ?? {}),
    ...(command.type === "runner_set_model" ? { model: command.value } : {}),
    ...(command.type === "runner_set_profile" ? { profile: command.value } : {}),
    ...(command.type === "runner_set_timeout" ? { timeoutMs: command.value } : {}),
    ...(command.type === "runner_set_verbosity"
      ? { verbosity: command.value }
      : {}),
  });

  await saveSession(dataDir, { ...session, runnerConfig: nextOverrides });

  if (command.type === "runner_set_model") {
    return `runner model set to ${command.value}`;
  }

  if (command.type === "runner_set_profile") {
    return `runner profile set to ${command.value}`;
  }

  if (command.type === "runner_set_timeout") {
    return `runner timeout set to ${command.value}`;
  }

  return `runner verbosity set to ${command.value}`;
}

export default function createRouter(deps: RouterDeps) {
  const queue = new ContactQueue();

  return {
    async handleInbound(message: InboundTextMessage): Promise<void> {
      if (!queue.acquire(message.peerId)) {
        await upsertSession(deps.dataDir, message.peerId, {
          wechatContextToken: message.contextToken,
        });
        queue.enqueue(message.peerId, message.text);
        return;
      }

      const startedAt = Date.now();

      try {
        const session =
          (await loadSession(deps.dataDir, message.peerId)) ??
          (await upsertSession(deps.dataDir, message.peerId, {
            wechatContextToken: message.contextToken,
          }));
        const parsed = parseInboundText(message.text);
        logger.info("router_inbound", {
          peerId: message.peerId,
          kind: parsed.kind,
        });

        if (parsed.kind === "invalid_command") {
          await deps.sendText(
            message.peerId,
            parsed.message,
            message.contextToken,
          );
          return;
        }

        if (parsed.kind === "command") {
          try {
            if (parsed.command.type === "send_image" || parsed.command.type === "send_file") {
              if (!deps.sendMediaFile) {
                throw new Error("sendMediaFile unavailable");
              }

              const kind = parsed.command.type === "send_image" ? "image" : "file";
            await deps.sendMediaFile(
              message.peerId,
              kind,
              parsed.command.value,
              message.contextToken,
            );
            return;
          }

            const reply = await applyCommand(
              deps.dataDir,
              message.peerId,
              deps.runnerDefaults,
              parsed.command,
            );
            logger.info("router_command_reply", {
              peerId: message.peerId,
              reply,
            });
            await deps.sendText(message.peerId, reply, message.contextToken);
          } catch (err) {
            await deps.sendText(
              message.peerId,
              errorMessage(err),
              message.contextToken,
            );
          }
          return;
        }

        try {
          await deps.sendText(
            message.peerId,
            "Received, processing.",
            message.contextToken,
          );

          const seenChunks: string[] = [];
          let sentVisibleChunk = false;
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
                const visibleChunk = sanitizeVisibleCodexOutput(chunk);
                if (!visibleChunk) {
                  return;
                }

                seenChunks.push(visibleChunk);
                sentVisibleChunk = true;

                for (const item of chunkForWeixin(visibleChunk)) {
                  await deps.sendText(message.peerId, item, message.contextToken);
                }
              },
            }),
          );
          const finishedAt = Date.now();
          const visibleFinalText = sanitizeVisibleCodexOutput(result.finalText);

          if (!sentVisibleChunk && visibleFinalText) {
            for (const item of chunkForWeixin(visibleFinalText)) {
              await deps.sendText(message.peerId, item, message.contextToken);
            }
          }

          const latestContextToken =
            (await loadSession(deps.dataDir, message.peerId))?.wechatContextToken ??
            message.contextToken;

          await saveSession(deps.dataDir, {
            ...session,
            wechatContextToken: latestContextToken,
            history: [
              ...session.history,
              { role: "user", text: parsed.text, ts: startedAt },
              { role: "assistant", text: visibleFinalText, ts: finishedAt },
            ],
            lastRun: {
              status: result.status,
              startedAt,
              finishedAt,
              summary: seenChunks[0] ?? visibleFinalText,
            },
          });
        } catch (err) {
          await deps.sendText(
            message.peerId,
            errorMessage(err),
            message.contextToken,
          );

          const latestContextToken =
            (await loadSession(deps.dataDir, message.peerId))?.wechatContextToken ??
            message.contextToken;
          const status: RunOnceResult["status"] =
            err instanceof Error && /timeout/i.test(err.message)
              ? "timeout"
              : "error";
          const finishedAt = Date.now();

          await saveSession(deps.dataDir, {
            ...session,
            wechatContextToken: latestContextToken,
            history: [
              ...session.history,
              { role: "user", text: parsed.text, ts: startedAt },
            ],
            lastRun: {
              status,
              startedAt,
              finishedAt,
              summary: errorMessage(err),
            },
          });
        }
      } finally {
        queue.release(message.peerId);

        const pending = queue.drain(message.peerId);

        if (pending) {
          const latestSession = await loadSession(deps.dataDir, message.peerId);

          await this.handleInbound({
            ...message,
            text: pending,
            contextToken: latestSession?.wechatContextToken ?? message.contextToken,
          });
        }
      }
    },
  };
}
