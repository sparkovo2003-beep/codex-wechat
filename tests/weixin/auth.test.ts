import { rm } from "node:fs/promises";
import { createRequire } from "node:module";
import os from "node:os";
import path from "node:path";

import { afterEach, describe, expect, it, vi } from "vitest";

import * as api from "../../src/weixin/api.js";
import { logger } from "../../src/util/logger.js";
import {
  loadSavedAuth,
  saveAuth,
  startLogin,
  waitLogin,
} from "../../src/weixin/auth.js";

const tempRoots: string[] = [];
const require = createRequire(import.meta.url);

afterEach(async () => {
  vi.restoreAllMocks();
  await Promise.all(
    tempRoots.splice(0).map((tempRoot) =>
      rm(tempRoot, { recursive: true, force: true }),
    ),
  );
});

describe("weixin auth persistence", () => {
  it("round-trips saved auth data exactly", async () => {
    const tempRoot = path.join(
      os.tmpdir(),
      `weixin-auth-test-${Date.now()}-${Math.random().toString(16).slice(2)}`,
    );
    tempRoots.push(tempRoot);

    const expected = {
      botToken: "token-1",
      accountId: "bot@im.bot",
      apiBaseUrl: "https://ilinkai.weixin.qq.com",
    };

    await saveAuth(tempRoot, expected);

    await expect(loadSavedAuth(tempRoot)).resolves.toEqual(expected);
  });
});

describe("weixin auth login flow", () => {
  it("startLogin renders the QR code and maps the response fields", async () => {
    vi.spyOn(api, "fetchQrCode").mockResolvedValue({
      qrcode: "qr-123",
      qrcode_img_content: "qr-image-content",
    });
    const qrcodeTerminal = require("qrcode-terminal") as {
      generate: (input: string, options?: { small?: boolean }) => void;
    };
    const generateSpy = vi
      .spyOn(qrcodeTerminal, "generate")
      .mockImplementation(function (this: unknown) {
        if (this !== qrcodeTerminal) {
          throw new Error("generate lost qrcode-terminal context");
        }
      });
    const logSpy = vi.spyOn(logger, "info").mockImplementation(() => {});

    await expect(startLogin("https://ilinkai.weixin.qq.com")).resolves.toEqual({
      qrcode: "qr-123",
      qrcodeUrl: "qr-image-content",
    });

    expect(generateSpy).toHaveBeenCalledWith("qr-image-content", { small: true });
    expect(logSpy).toHaveBeenCalledWith("weixin_qr_ready");
  });

  it("waitLogin maps a confirmed login into saved auth", async () => {
    vi.spyOn(api, "fetchQrStatus").mockResolvedValue({
      status: "confirmed",
      bot_token: "token-1",
      ilink_bot_id: "bot@im.bot",
      baseurl: "https://confirmed.weixin.qq.com",
    });

    await expect(
      waitLogin("https://ilinkai.weixin.qq.com", "qr-123"),
    ).resolves.toEqual({
      botToken: "token-1",
      accountId: "bot@im.bot",
      apiBaseUrl: "https://confirmed.weixin.qq.com",
    });
  });

  it("waitLogin rejects expired QR codes", async () => {
    vi.spyOn(api, "fetchQrStatus").mockResolvedValue({
      status: "expired",
    });

    await expect(
      waitLogin("https://ilinkai.weixin.qq.com", "qr-123"),
    ).rejects.toThrow("weixin login qrcode expired");
  });

  it("waitLogin rejects confirmed responses missing auth fields", async () => {
    vi.spyOn(api, "fetchQrStatus").mockResolvedValue({
      status: "confirmed",
      ilink_bot_id: "bot@im.bot",
    });

    await expect(
      waitLogin("https://ilinkai.weixin.qq.com", "qr-123"),
    ).rejects.toThrow("confirmed login response missing auth fields");
  });
});
