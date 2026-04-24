import { randomUUID } from "node:crypto";

import { authHeaders as buildAuthHeaders, getConfig, postTyping } from "./api.js";
import { logger } from "../util/logger.js";

export type SendOptions = {
  apiBaseUrl: string;
  botToken: string;
};

export function authHeaders(token: string): HeadersInit {
  return {
    "Content-Type": "application/json",
    ...buildAuthHeaders(token),
  };
}

function nextClientId(): string {
  return randomUUID();
}

export async function sendText(
  opts: SendOptions,
  peerId: string,
  text: string,
  contextToken?: string,
): Promise<void> {
  logger.info("weixin_send_text_start", {
    peerId,
    hasContextToken: Boolean(contextToken),
    textLength: text.length,
  });

  const response = await fetch(`${opts.apiBaseUrl}/ilink/bot/sendmessage`, {
    method: "POST",
    headers: authHeaders(opts.botToken),
    body: JSON.stringify({
      msg: {
        from_user_id: "",
        to_user_id: peerId,
        client_id: nextClientId(),
        message_type: 2,
        message_state: 2,
        item_list: [{ type: 1, text_item: { text } }],
        context_token: contextToken,
      },
      base_info: { channel_version: "0.1.0" },
    }),
  });

  if (!response.ok) {
    throw new Error(
      `POST ${opts.apiBaseUrl}/ilink/bot/sendmessage failed with status ${response.status}`,
    );
  }

  const payload = (await response.json()) as {
    ret?: number;
    errcode?: number;
    errmsg?: string;
  };
  if (typeof payload.ret === "number" && payload.ret !== 0) {
    throw new Error(payload.errmsg ?? `gateway ret ${payload.ret}`);
  }
  if (typeof payload.errcode === "number" && payload.errcode !== 0) {
    throw new Error(payload.errmsg ?? `gateway errcode ${payload.errcode}`);
  }

  logger.info("weixin_send_text_ok", {
    peerId,
    hasContextToken: Boolean(contextToken),
    textLength: text.length,
  });
}

export async function isTypingSupported(
  opts: SendOptions,
  peerId: string,
  contextToken?: string,
): Promise<boolean> {
  const response = await getConfig(opts, peerId, contextToken);
  return response.send_typing_available === true && Boolean(response.typing_ticket);
}

export async function sendTyping(
  opts: SendOptions,
  peerId: string,
  command: "Typing" | "Cancel",
  contextToken?: string,
): Promise<void> {
  const response = await getConfig(opts, peerId, contextToken);

  if (!response.typing_ticket) {
    throw new Error("typing_ticket unavailable");
  }

  await postTyping(
    opts,
    peerId,
    response.typing_ticket,
    command === "Typing" ? 1 : 2,
  );
}
