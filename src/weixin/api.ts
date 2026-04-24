import type {
  GetConfigResponse,
  GetUpdatesResponse,
  LoginStartResponse,
  LoginStatusResponse,
} from "./types.js";

export async function getJson<T>(
  url: string,
  headers?: HeadersInit,
): Promise<T> {
  const response = await fetch(url, {
    method: "GET",
    headers,
  });

  if (!response.ok) {
    throw new Error(`GET ${url} failed with status ${response.status}`);
  }

  return (await response.json()) as T;
}

export async function postJson<T>(
  url: string,
  body: unknown,
  headers?: HeadersInit,
): Promise<T> {
  const response = await fetch(url, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      ...headers,
    },
    body: JSON.stringify(body),
  });

  if (!response.ok) {
    throw new Error(`POST ${url} failed with status ${response.status}`);
  }

  return (await response.json()) as T;
}

export function authHeaders(token?: string): HeadersInit {
  if (!token) {
    return {};
  }

  return {
    AuthorizationType: "bot_token",
    Authorization: token,
  };
}

export function fetchQrCode(apiBaseUrl: string): Promise<LoginStartResponse> {
  const url = new URL("/ilink/bot/get_bot_qrcode", apiBaseUrl);
  url.searchParams.set("bot_type", "3");
  return getJson<LoginStartResponse>(url.toString());
}

export function fetchQrStatus(
  apiBaseUrl: string,
  qrcode: string,
): Promise<LoginStatusResponse> {
  const url = new URL("/ilink/bot/get_qrcode_status", apiBaseUrl);
  url.searchParams.set("qrcode", qrcode);
  return getJson<LoginStatusResponse>(url.toString());
}

export function getUpdates(
  opts: { apiBaseUrl: string; botToken?: string },
  getUpdatesBuf?: string,
): Promise<GetUpdatesResponse> {
  const url = new URL("/ilink/bot/getupdates", opts.apiBaseUrl);
  return postJson<GetUpdatesResponse>(
    url.toString(),
    {
      get_updates_buf: getUpdatesBuf,
      base_info: {
        channel_version: "0.1.0",
      },
    },
    authHeaders(opts.botToken),
  );
}

export function getConfig(opts: {
  apiBaseUrl: string;
  botToken?: string;
}): Promise<GetConfigResponse> {
  const url = new URL("/ilink/bot/getconfig", opts.apiBaseUrl);
  return postJson<GetConfigResponse>(
    url.toString(),
    {
      base_info: {
        channel_version: "0.1.0",
      },
    },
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
      base_info: {
        channel_version: "0.1.0",
      },
    },
    authHeaders(opts.botToken),
  );
}
