import path from "node:path";
import { createRequire } from "node:module";
import { setTimeout as delay } from "node:timers/promises";

import { readJson, writeJson } from "../util/fs.js";
import { logger } from "../util/logger.js";
import { fetchQrCode, fetchQrStatus } from "./api.js";
import type { SavedAuth } from "./types.js";

const require = createRequire(import.meta.url);

export function authFile(dataDir: string): string {
  return path.join(dataDir, "auth", "weixin-auth.json");
}

export function loadSavedAuth(dataDir: string): Promise<SavedAuth | null> {
  return readJson<SavedAuth>(authFile(dataDir));
}

export function saveAuth(dataDir: string, auth: SavedAuth): Promise<void> {
  return writeJson(authFile(dataDir), auth);
}

export async function startLogin(
  apiBaseUrl: string,
): Promise<{ qrcode: string; qrcodeUrl: string }> {
  const response = await fetchQrCode(apiBaseUrl);
  const qrcodeTerminal = require("qrcode-terminal") as {
    generate?: (input: string, options?: { small?: boolean }) => void;
  };
  const generate = qrcodeTerminal.generate;

  if (!generate) {
    throw new Error("qrcode-terminal generate() is unavailable");
  }

  generate(response.qrcode_img_content, { small: true });
  logger.info("weixin_qr_ready");

  return {
    qrcode: response.qrcode,
    qrcodeUrl: response.qrcode_img_content,
  };
}

export async function waitLogin(
  apiBaseUrl: string,
  qrcode: string,
): Promise<SavedAuth> {
  for (;;) {
    const status = await fetchQrStatus(apiBaseUrl, qrcode);

    if (status.status === "confirmed") {
      if (!status.bot_token || !status.ilink_bot_id) {
        throw new Error("confirmed login response missing auth fields");
      }

      return {
        botToken: status.bot_token,
        accountId: status.ilink_bot_id,
        apiBaseUrl: status.baseurl ?? apiBaseUrl,
      };
    }

    if (status.status === "expired") {
      throw new Error("weixin login qrcode expired");
    }

    await delay(1000);
  }
}
