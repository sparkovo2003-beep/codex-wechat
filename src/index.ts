import { pathToFileURL } from "node:url";

import { createTypingController } from "./app/typing.js";
import createRouter from "./app/router.js";
import { runnerDefaultsFromEnv } from "./codex/runner-config.js";
import { loadEnv } from "./config/env.js";
import { runCodexOnce } from "./codex/runner.js";
import {
  loadSavedAuth,
  saveAuth,
  startLogin,
  waitLogin,
} from "./weixin/auth.js";
import { startPollLoop } from "./weixin/poller.js";
import { sendFileAttachment, sendImageFile } from "./weixin/media.js";
import {
  isTypingSupported,
  sendText,
  sendTyping,
} from "./weixin/sender.js";

import type { AppEnv } from "./config/env.js";
import type { RouterDeps } from "./app/router.js";
import type { RunOnceArgs, RunOnceResult } from "./codex/runner.js";
import type { SavedAuth } from "./weixin/types.js";
import type { InboundTextMessage } from "./weixin/poller.js";

type RouterLike = {
  handleInbound(message: InboundTextMessage): Promise<void>;
};

export type MainDeps = {
  loadEnv: () => AppEnv;
  loadSavedAuth: (dataDir: string) => Promise<SavedAuth | null>;
  saveAuth: (dataDir: string, auth: SavedAuth) => Promise<void>;
  startLogin: (
    apiBaseUrl: string,
  ) => Promise<{ qrcode: string; qrcodeUrl: string }>;
  waitLogin: (apiBaseUrl: string, qrcode: string) => Promise<SavedAuth>;
  createRouter: (deps: RouterDeps) => RouterLike;
  runCodexOnce: (args: RunOnceArgs) => Promise<RunOnceResult>;
  sendText: (
    opts: { apiBaseUrl: string; botToken: string },
    peerId: string,
    text: string,
    contextToken?: string,
  ) => Promise<void>;
  sendImageFile: (
    opts: {
      apiBaseUrl: string;
      cdnBaseUrl: string;
      botToken: string;
      workdir: string;
    },
    peerId: string,
    filePath: string,
    contextToken?: string,
  ) => Promise<void>;
  sendFileAttachment: (
    opts: {
      apiBaseUrl: string;
      cdnBaseUrl: string;
      botToken: string;
      workdir: string;
    },
    peerId: string,
    filePath: string,
    contextToken?: string,
  ) => Promise<void>;
  isTypingSupported: (opts: {
    apiBaseUrl: string;
    botToken: string;
  }, peerId: string, contextToken?: string) => Promise<boolean>;
  sendTyping: (
    opts: { apiBaseUrl: string; botToken: string },
    peerId: string,
    command: "Typing" | "Cancel",
    contextToken?: string,
  ) => Promise<void>;
  startPollLoop: (
    auth: SavedAuth,
    dataDir: string,
    onMessage: (message: InboundTextMessage) => Promise<void>,
  ) => Promise<void>;
  logError: (error: unknown) => void;
  exit: (code: number) => never;
};

const defaultDeps: MainDeps = {
  loadEnv,
  loadSavedAuth,
  saveAuth,
  startLogin,
  waitLogin,
  createRouter,
  runCodexOnce,
  sendText,
  sendImageFile,
  sendFileAttachment,
  isTypingSupported,
  sendTyping,
  startPollLoop: async (auth, dataDir, onMessage) => {
    await startPollLoop(auth, dataDir, onMessage);
  },
  logError: (error) => {
    console.error(error);
  },
  exit: (code) => process.exit(code),
};

export function createMain(deps: MainDeps = defaultDeps): () => Promise<void> {
  return async function main(): Promise<void> {
    const env = deps.loadEnv();

    let auth = await deps.loadSavedAuth(env.dataDir);
    if (!auth) {
      const login = await deps.startLogin(env.weixinApiBase);
      auth = await deps.waitLogin(env.weixinApiBase, login.qrcode);
      await deps.saveAuth(env.dataDir, auth);
    }

    const router = deps.createRouter({
      dataDir: env.dataDir,
      runnerDefaults: runnerDefaultsFromEnv(env),
      typing: createTypingController({
        isTypingSupported: (peerId, contextToken) =>
          deps.isTypingSupported(
            {
              apiBaseUrl: auth.apiBaseUrl,
              botToken: auth.botToken,
            },
            peerId,
            contextToken,
          ),
        sendTyping: (peerId, command, contextToken) =>
          deps.sendTyping(
            {
              apiBaseUrl: auth.apiBaseUrl,
              botToken: auth.botToken,
            },
            peerId,
            command,
            contextToken,
          ),
      }),
      runCodex: (args) =>
        deps.runCodexOnce({
          ...args,
          workdir: env.workdir,
          codexBin: env.codexBin,
          codexArgs: env.codexArgs,
          timeoutMs: env.codexTimeoutMs,
        }),
      sendText: (peerId, text, contextToken) =>
        deps.sendText(
          {
            apiBaseUrl: auth.apiBaseUrl,
            botToken: auth.botToken,
          },
          peerId,
          text,
          contextToken,
        ),
      sendMediaFile: (peerId, kind, filePath, contextToken) =>
        kind === "image"
          ? deps.sendImageFile(
              {
                apiBaseUrl: auth.apiBaseUrl,
                cdnBaseUrl: env.weixinCdnBase,
                botToken: auth.botToken,
                workdir: env.workdir,
              },
              peerId,
              filePath,
              contextToken,
            )
          : deps.sendFileAttachment(
              {
                apiBaseUrl: auth.apiBaseUrl,
                cdnBaseUrl: env.weixinCdnBase,
                botToken: auth.botToken,
                workdir: env.workdir,
              },
              peerId,
              filePath,
              contextToken,
            ),
    });

    await deps.startPollLoop(auth, env.dataDir, (message) =>
      router.handleInbound(message),
    );
  };
}

export async function runCli(deps: MainDeps = defaultDeps): Promise<void> {
  try {
    await createMain(deps)();
  } catch (error) {
    deps.logError(error);
    deps.exit(1);
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  void runCli();
}
