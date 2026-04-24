import { getConfig, postTyping } from "./api.js";

export type SendOptions = {
  apiBaseUrl: string;
  botToken: string;
};

export function authHeaders(token: string): HeadersInit {
  return {
    "Content-Type": "application/json",
    AuthorizationType: "bot_token",
    Authorization: token,
  };
}

export async function sendText(
  opts: SendOptions,
  peerId: string,
  text: string,
  contextToken?: string,
): Promise<void> {
  const response = await fetch(`${opts.apiBaseUrl}/ilink/bot/sendmessage`, {
    method: "POST",
    headers: authHeaders(opts.botToken),
    body: JSON.stringify({
      msg: {
        to_user_id: peerId,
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
}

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
