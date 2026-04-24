import path from "node:path";

import { readJson, writeJson } from "../util/fs.js";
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

export default function nextTextMessage(
  resp: GetUpdatesResponse,
): InboundTextMessage | null {
  if (!resp.get_updates_buf) {
    return null;
  }

  const message = resp.msgs?.find((candidate): candidate is WeixinMessage => {
    if (!candidate || typeof candidate !== "object") {
      return false;
    }

    const messageCandidate = candidate as WeixinMessage;
    const item = messageCandidate.item_list?.[0];
    return Boolean(
      messageCandidate.from_user_id &&
        typeof messageCandidate.from_user_id === "string" &&
        item?.text_item?.text &&
        typeof item.text_item.text === "string",
    );
  });

  if (!message) {
    return null;
  }

  const item = Array.isArray(message.item_list) ? message.item_list[0] : null;
  const textItem =
    item &&
    typeof item === "object" &&
    "text_item" in item &&
    item.text_item &&
    typeof item.text_item === "object"
      ? item.text_item
      : null;

  if (!item || !textItem || !("text" in textItem) || typeof textItem.text !== "string") {
    return null;
  }

  return {
    peerId: message.from_user_id as string,
    text: textItem.text,
    contextToken:
      typeof message.context_token === "string" ? message.context_token : undefined,
    nextBuf: resp.get_updates_buf,
  };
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

      if (response.get_updates_buf) {
        await saveSyncBuf(dataDir, response.get_updates_buf);
        getUpdatesBuf = response.get_updates_buf;
      }

      const inbound = nextTextMessage(response);
      if (inbound) {
        await onMessage(inbound);
      }
    } catch {
      await sleep(2000);
    }
  }
}
