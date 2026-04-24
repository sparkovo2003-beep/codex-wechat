import { randomInt } from "node:crypto";

import type {
  GetConfigResponse,
  GetUploadUrlResponse,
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

function assertGatewayOk<
  T extends { ret?: number; errcode?: number; errmsg?: string },
>(
  response: T,
): T {
  if (typeof response.ret === "number" && response.ret !== 0) {
    throw new Error(response.errmsg ?? `gateway ret ${response.ret}`);
  }

  if (typeof response.errcode === "number" && response.errcode !== 0) {
    throw new Error(response.errmsg ?? `gateway errcode ${response.errcode}`);
  }

  return response;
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

  const wechatUin = Buffer.from(String(randomInt(0xffffffff)), "utf8").toString(
    "base64",
  );

  return {
    AuthorizationType: "ilink_bot_token",
    Authorization: `Bearer ${token}`,
    "X-WECHAT-UIN": wechatUin,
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
  ).then(assertGatewayOk);
}

export function getConfig(opts: {
  apiBaseUrl: string;
  botToken?: string;
}, ilinkUserId: string, contextToken?: string): Promise<GetConfigResponse> {
  const url = new URL("/ilink/bot/getconfig", opts.apiBaseUrl);
  return postJson<GetConfigResponse>(
    url.toString(),
    {
      ilink_user_id: ilinkUserId,
      context_token: contextToken,
      base_info: {
        channel_version: "0.1.0",
      },
    },
    authHeaders(opts.botToken),
  ).then(assertGatewayOk);
}

export function getUploadUrl(
  opts: { apiBaseUrl: string; botToken?: string },
  params: {
    filekey: string;
    media_type: number;
    to_user_id: string;
    rawsize: number;
    rawfilemd5: string;
    filesize: number;
    no_need_thumb: boolean;
    aeskey: string;
  },
): Promise<GetUploadUrlResponse> {
  const url = new URL("/ilink/bot/getuploadurl", opts.apiBaseUrl);
  return postJson<GetUploadUrlResponse>(
    url.toString(),
    {
      ...params,
      base_info: {
        channel_version: "0.1.0",
      },
    },
    authHeaders(opts.botToken),
  ).then(assertGatewayOk);
}

export function postTyping(
  opts: { apiBaseUrl: string; botToken?: string },
  ilinkUserId: string,
  typingTicket: string,
  status: 1 | 2,
): Promise<Record<string, unknown>> {
  const url = new URL("/ilink/bot/sendtyping", opts.apiBaseUrl);
  return postJson<Record<string, unknown> & { errcode?: number; errmsg?: string }>(
    url.toString(),
    {
      ilink_user_id: ilinkUserId,
      typing_ticket: typingTicket,
      status,
      base_info: {
        channel_version: "0.1.0",
      },
    },
    authHeaders(opts.botToken),
  ).then(assertGatewayOk);
}
