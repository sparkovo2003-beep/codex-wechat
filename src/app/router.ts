import chunkForWeixin from "../codex/stream-parser.js";
import ContactQueue from "../session/queue.js";
import { loadSession, saveSession, upsertSession } from "../session/store.js";
import { errorMessage } from "./fault-guard.js";
import { withTyping } from "./typing.js";

import type { RunOnceArgs, RunOnceResult } from "../codex/runner.js";
import type { InboundTextMessage } from "../weixin/poller.js";

export type RouterDeps = {
  dataDir: string;
  runCodex: (args: RunOnceArgs) => Promise<RunOnceResult>;
  sendText: (
    peerId: string,
    text: string,
    contextToken?: string,
  ) => Promise<void>;
};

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
        try {
          await deps.sendText(
            message.peerId,
            "Received, processing.",
            message.contextToken,
          );

          const seenChunks: string[] = [];
          const result = await withTyping(() =>
            deps.runCodex({
              peerId: message.peerId,
              workdir: "",
              mode: "read_only",
              history: session.history,
              input: message.text,
              onChunk: async (chunk) => {
                seenChunks.push(chunk);

                for (const item of chunkForWeixin(chunk)) {
                  await deps.sendText(message.peerId, item, message.contextToken);
                }
              },
            }),
          );
          const finishedAt = Date.now();
          const latestContextToken =
            (await loadSession(deps.dataDir, message.peerId))?.wechatContextToken ??
            message.contextToken;

          await saveSession(deps.dataDir, {
            ...session,
            wechatContextToken: latestContextToken,
            history: [
              ...session.history,
              { role: "user", text: message.text, ts: startedAt },
              { role: "assistant", text: result.finalText, ts: finishedAt },
            ],
            lastRun: {
              status: result.status,
              startedAt,
              finishedAt,
              summary: seenChunks[0] ?? result.finalText,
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
              { role: "user", text: message.text, ts: startedAt },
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
