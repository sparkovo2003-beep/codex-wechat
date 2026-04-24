import path from "node:path";

import { readJson, writeJson } from "../util/fs.js";
import { logger } from "../util/logger.js";
import { sleep } from "../util/time.js";
import { getUpdates } from "./api.js";
import type { GetUpdatesResponse, SavedAuth, WeixinMessage } from "./types.js";

export type InboundTextMessage = {
  peerId: string;
  text: string;
  contextToken?: string;
  nextBuf: string;
};

export function syncFile(dataDir: string): string {
  return path.join(dataDir, "auth", "sync-buf.json");
}

export async function loadSyncBuf(dataDir: string): Promise<string> {
  return (await readJson<string>(syncFile(dataDir))) ?? "";
}

export function saveSyncBuf(
  dataDir: string,
  getUpdatesBuf: string,
): Promise<void> {
  return writeJson(syncFile(dataDir), getUpdatesBuf);
}

function asInboundTextMessage(
  message: WeixinMessage,
  nextBuf: string,
): InboundTextMessage | null {
  const item = message.item_list?.[0];
  const text = item?.text_item?.text;

  if (typeof message.from_user_id !== "string" || typeof text !== "string") {
    return null;
  }

  return {
    peerId: message.from_user_id,
    text,
    contextToken:
      typeof message.context_token === "string" ? message.context_token : undefined,
    nextBuf,
  };
}

export function extractTextMessages(
  resp: GetUpdatesResponse,
): InboundTextMessage[] {
  if (!resp.get_updates_buf) {
    return [];
  }

  return (resp.msgs ?? [])
    .filter((candidate): candidate is WeixinMessage => {
      return Boolean(candidate && typeof candidate === "object");
    })
    .map((message) => asInboundTextMessage(message, resp.get_updates_buf!))
    .filter((message): message is InboundTextMessage => message !== null);
}

export async function handlePollResponse(
  dataDir: string,
  resp: GetUpdatesResponse,
  onMessage: (message: InboundTextMessage) => Promise<void>,
): Promise<string> {
  const inboundMessages = extractTextMessages(resp);

  for (const inbound of inboundMessages) {
    await onMessage(inbound);
  }

  if (!resp.get_updates_buf) {
    return "";
  }

  await saveSyncBuf(dataDir, resp.get_updates_buf);
  return resp.get_updates_buf;
}

export function resolveNextSyncBuf(
  previousBuf: string,
  nextBuf: string,
): string {
  return nextBuf || previousBuf;
}

export async function startPollLoop(
  auth: SavedAuth,
  dataDir: string,
  onMessage: (message: InboundTextMessage) => Promise<void>,
): Promise<never> {
  let getUpdatesBuf = await loadSyncBuf(dataDir);

  for (;;) {
    try {
      const response = await getUpdates(
        {
          apiBaseUrl: auth.apiBaseUrl,
          botToken: auth.botToken,
        },
        getUpdatesBuf,
      );

      getUpdatesBuf = resolveNextSyncBuf(
        getUpdatesBuf,
        await handlePollResponse(dataDir, response, onMessage),
      );
    } catch (error) {
      logger.warn("weixin_poll_error", {
        error: error instanceof Error ? error.message : String(error),
      });
      await sleep(2000);
    }
  }
}
