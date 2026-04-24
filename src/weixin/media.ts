import { createCipheriv, createHash, randomBytes, randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import path from "node:path";

import { getUploadUrl } from "./api.js";
import { authHeaders } from "./sender.js";
import { logger } from "../util/logger.js";
import { UploadMediaType } from "./types.js";

export type MediaSendOptions = {
  apiBaseUrl: string;
  cdnBaseUrl: string;
  botToken: string;
  workdir: string;
};

type UploadedMedia = {
  encryptedQueryParam: string;
  aesKeyHex: string;
  plaintextSize: number;
  ciphertextSize: number;
};

function aesEcbPaddedSize(plaintextSize: number): number {
  return Math.ceil((plaintextSize + 1) / 16) * 16;
}

function encryptAesEcb(plaintext: Buffer, key: Buffer): Buffer {
  const cipher = createCipheriv("aes-128-ecb", key, null);
  return Buffer.concat([cipher.update(plaintext), cipher.final()]);
}

function buildCdnUploadUrl(
  cdnBaseUrl: string,
  uploadParam: string,
  filekey: string,
): string {
  return `${cdnBaseUrl}/upload?encrypted_query_param=${encodeURIComponent(uploadParam)}&filekey=${encodeURIComponent(filekey)}`;
}

function resolveMediaPath(workdir: string, filePath: string): string {
  const trimmed = filePath.trim();
  const unwrapped =
    (trimmed.startsWith("<") && trimmed.endsWith(">")) ||
    (trimmed.startsWith("\"") && trimmed.endsWith("\""))
      ? trimmed.slice(1, -1).trim()
      : trimmed;

  return path.isAbsolute(unwrapped) ? unwrapped : path.resolve(workdir, unwrapped);
}

async function uploadMedia(
  opts: MediaSendOptions,
  peerId: string,
  filePath: string,
  mediaType: number,
): Promise<UploadedMedia> {
  const resolvedPath = resolveMediaPath(opts.workdir, filePath);
  const plaintext = await readFile(resolvedPath);
  const rawsize = plaintext.length;
  const rawfilemd5 = createHash("md5").update(plaintext).digest("hex");
  const filesize = aesEcbPaddedSize(rawsize);
  const filekey = randomBytes(16).toString("hex");
  const aeskey = randomBytes(16);
  const aesKeyHex = aeskey.toString("hex");

  const upload = await getUploadUrl(
    {
      apiBaseUrl: opts.apiBaseUrl,
      botToken: opts.botToken,
    },
    {
      filekey,
      media_type: mediaType,
      to_user_id: peerId,
      rawsize,
      rawfilemd5,
      filesize,
      no_need_thumb: true,
      aeskey: aesKeyHex,
    },
  );

  const uploadUrl = upload.upload_full_url?.trim()
    ? upload.upload_full_url.trim()
    : upload.upload_param
      ? buildCdnUploadUrl(opts.cdnBaseUrl, upload.upload_param, filekey)
      : null;

  if (!uploadUrl) {
    throw new Error("getuploadurl returned no CDN upload URL");
  }

  const ciphertext = encryptAesEcb(plaintext, aeskey);
  const response = await fetch(uploadUrl, {
    method: "POST",
    headers: {
      "Content-Type": "application/octet-stream",
    },
    body: new Uint8Array(ciphertext),
  });

  if (response.status !== 200) {
    throw new Error(`CDN upload failed with status ${response.status}`);
  }

  const encryptedQueryParam = response.headers.get("x-encrypted-param");
  if (!encryptedQueryParam) {
    throw new Error("CDN upload response missing x-encrypted-param");
  }

  return {
    encryptedQueryParam,
    aesKeyHex,
    plaintextSize: rawsize,
    ciphertextSize: ciphertext.length,
  };
}

async function sendMediaMessage(
  opts: MediaSendOptions,
  peerId: string,
  item: Record<string, unknown>,
  contextToken?: string,
): Promise<void> {
  const response = await fetch(`${opts.apiBaseUrl}/ilink/bot/sendmessage`, {
    method: "POST",
    headers: authHeaders(opts.botToken),
    body: JSON.stringify({
      msg: {
        from_user_id: "",
        to_user_id: peerId,
        client_id: randomUUID(),
        message_type: 2,
        message_state: 2,
        item_list: [item],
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
}

export async function sendImageFile(
  opts: MediaSendOptions,
  peerId: string,
  filePath: string,
  contextToken?: string,
): Promise<void> {
  const uploaded = await uploadMedia(opts, peerId, filePath, UploadMediaType.IMAGE);
  logger.info("weixin_send_image_start", {
    peerId,
    filePath,
    plaintextSize: uploaded.plaintextSize,
  });
  await sendMediaMessage(
    opts,
    peerId,
    {
      type: 2,
      image_item: {
        media: {
          encrypt_query_param: uploaded.encryptedQueryParam,
          aes_key: Buffer.from(uploaded.aesKeyHex).toString("base64"),
          encrypt_type: 1,
        },
        mid_size: uploaded.ciphertextSize,
      },
    },
    contextToken,
  );
}

export async function sendFileAttachment(
  opts: MediaSendOptions,
  peerId: string,
  filePath: string,
  contextToken?: string,
): Promise<void> {
  const resolvedPath = resolveMediaPath(opts.workdir, filePath);
  const uploaded = await uploadMedia(opts, peerId, resolvedPath, UploadMediaType.FILE);
  logger.info("weixin_send_file_start", {
    peerId,
    filePath: resolvedPath,
    plaintextSize: uploaded.plaintextSize,
  });
  await sendMediaMessage(
    opts,
    peerId,
    {
      type: 4,
      file_item: {
        media: {
          encrypt_query_param: uploaded.encryptedQueryParam,
          aes_key: Buffer.from(uploaded.aesKeyHex).toString("base64"),
          encrypt_type: 1,
        },
        file_name: path.basename(resolvedPath),
        len: String(uploaded.plaintextSize),
      },
    },
    contextToken,
  );
}
