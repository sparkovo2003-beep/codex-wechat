import { describe, expect, it, vi } from "vitest";

import { createMain } from "../src/index.js";

function unexpectedExit(code: number): never {
  throw new Error(`unexpected exit ${code}`);
}

describe("createMain", () => {
  it("reuses saved auth and wires router dependencies from env", async () => {
    const env = {
      workdir: "D:\\wechat-workdir",
      dataDir: "D:\\wechat-data",
      weixinApiBase: "https://ilinkai.weixin.qq.com",
      weixinCdnBase: "https://novac2c.cdn.weixin.qq.com/c2c",
      codexBin: "codex",
      codexArgs: ["exec", "--json"],
      codexTimeoutMs: 120000,
      codexProfile: "default",
      codexModel: "gpt-5.4-mini",
      codexVerbosity: "medium" as const,
    };
    const auth = {
      apiBaseUrl: "https://confirmed.weixin.qq.com",
      botToken: "token-1",
      accountId: "bot@im.bot",
    };
    const loadSavedAuth = vi.fn().mockResolvedValue(auth);
    const saveAuth = vi.fn();
    const startLogin = vi.fn();
    const waitLogin = vi.fn();
    const runCodexOnce = vi.fn().mockResolvedValue({
      status: "ok",
      finalText: "ok",
    });
    const sendImageFile = vi.fn().mockResolvedValue(undefined);
    const sendFileAttachment = vi.fn().mockResolvedValue(undefined);
    const isTypingSupported = vi.fn().mockResolvedValue(true);
    const sendTyping = vi.fn().mockResolvedValue(undefined);
    const sendText = vi.fn().mockResolvedValue(undefined);
    const routerHandleInbound = vi.fn().mockResolvedValue(undefined);
    let capturedRouterDeps:
      | {
          dataDir: string;
          runCodex: (args: {
            peerId: string;
            workdir: string;
            mode: "read_only";
            runnerConfig: {
              profile?: string;
              model?: string;
              timeoutMs: number;
              verbosity: "low" | "medium" | "high";
            };
            history: [];
            input: string;
            onChunk: (chunk: string) => Promise<void>;
          }) => Promise<unknown>;
          sendText: (
            peerId: string,
            text: string,
            contextToken?: string,
          ) => Promise<void>;
          sendMediaFile?: (
            peerId: string,
            kind: "image" | "file",
            filePath: string,
            contextToken?: string,
          ) => Promise<void>;
        }
      | undefined;
    const createRouter = vi.fn((deps) => {
      capturedRouterDeps = deps;
      return { handleInbound: routerHandleInbound };
    });
    const startPollLoop = vi
      .fn<
        (
          authArg: typeof auth,
          dataDir: string,
          onMessage: (message: {
            peerId: string;
            text: string;
            contextToken?: string;
            nextBuf: string;
          }) => Promise<void>,
        ) => Promise<void>
      >()
      .mockImplementation(async (_authArg, _dataDir, onMessage) => {
        await onMessage({
          peerId: "user@im.wechat",
          text: "hello",
          contextToken: "ctx-1",
          nextBuf: "buf-1",
        });
      });

    const main = createMain({
      loadEnv: () => env,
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
      startPollLoop,
      logError: vi.fn(),
      exit: unexpectedExit,
    });

    await main();

    expect(loadSavedAuth).toHaveBeenCalledWith(env.dataDir);
    expect(startLogin).not.toHaveBeenCalled();
    expect(waitLogin).not.toHaveBeenCalled();
    expect(saveAuth).not.toHaveBeenCalled();
    expect(createRouter).toHaveBeenCalledOnce();
    expect(capturedRouterDeps?.dataDir).toBe(env.dataDir);
    expect(startPollLoop).toHaveBeenCalledWith(auth, env.dataDir, expect.any(Function));
    expect(routerHandleInbound).toHaveBeenCalledWith({
      peerId: "user@im.wechat",
      text: "hello",
      contextToken: "ctx-1",
      nextBuf: "buf-1",
    });

    await capturedRouterDeps?.runCodex({
      peerId: "user@im.wechat",
      workdir: "",
      mode: "read_only",
      runnerConfig: {
        profile: "default",
        model: "gpt-5.4-mini",
        timeoutMs: 120000,
        verbosity: "medium",
      },
      history: [],
      input: "explain this",
      onChunk: async () => {},
    });
    expect(runCodexOnce).toHaveBeenCalledWith({
      peerId: "user@im.wechat",
      workdir: env.workdir,
      mode: "read_only",
      history: [],
      input: "explain this",
      onChunk: expect.any(Function),
      runnerConfig: {
        profile: "default",
        model: "gpt-5.4-mini",
        timeoutMs: 120000,
        verbosity: "medium",
      },
      codexBin: env.codexBin,
      codexArgs: env.codexArgs,
      timeoutMs: env.codexTimeoutMs,
    });

    await capturedRouterDeps?.sendText("user@im.wechat", "reply", "ctx-1");
    expect(sendText).toHaveBeenCalledWith(
      {
        apiBaseUrl: auth.apiBaseUrl,
        botToken: auth.botToken,
      },
      "user@im.wechat",
      "reply",
      "ctx-1",
    );

    await capturedRouterDeps?.sendMediaFile?.(
      "user@im.wechat",
      "image",
      "artifacts\\diagram.png",
      "ctx-2",
    );
    expect(sendImageFile).toHaveBeenCalledWith(
      {
        apiBaseUrl: auth.apiBaseUrl,
        cdnBaseUrl: env.weixinCdnBase,
        botToken: auth.botToken,
        workdir: env.workdir,
      },
      "user@im.wechat",
      "artifacts\\diagram.png",
      "ctx-2",
    );
  });

  it("starts login and saves auth before polling when no saved auth exists", async () => {
    const env = {
      workdir: "D:\\wechat-workdir",
      dataDir: "D:\\wechat-data",
      weixinApiBase: "https://ilinkai.weixin.qq.com",
      weixinCdnBase: "https://novac2c.cdn.weixin.qq.com/c2c",
      codexBin: "codex",
      codexArgs: ["exec"],
      codexTimeoutMs: 120000,
      codexProfile: "default",
      codexModel: "gpt-5.4-mini",
      codexVerbosity: "medium" as const,
    };
    const auth = {
      apiBaseUrl: "https://confirmed.weixin.qq.com",
      botToken: "token-1",
      accountId: "bot@im.bot",
    };
    const loadSavedAuth = vi.fn().mockResolvedValue(null);
    const saveAuth = vi.fn().mockResolvedValue(undefined);
    const startLogin = vi.fn().mockResolvedValue({
      qrcode: "qr-123",
      qrcodeUrl: "https://example.com/qr",
    });
    const waitLogin = vi.fn().mockResolvedValue(auth);
    const sendImageFile = vi.fn().mockResolvedValue(undefined);
    const sendFileAttachment = vi.fn().mockResolvedValue(undefined);
    const isTypingSupported = vi.fn().mockResolvedValue(true);
    const sendTyping = vi.fn().mockResolvedValue(undefined);
    const startPollLoop = vi.fn().mockResolvedValue(undefined);

    const main = createMain({
      loadEnv: () => env,
      loadSavedAuth,
      saveAuth,
      startLogin,
      waitLogin,
      createRouter: vi.fn(() => ({ handleInbound: vi.fn() })),
      runCodexOnce: vi.fn(),
      sendText: vi.fn(),
      sendImageFile,
      sendFileAttachment,
      isTypingSupported,
      sendTyping,
      startPollLoop,
      logError: vi.fn(),
      exit: unexpectedExit,
    });

    await main();

    expect(startLogin).toHaveBeenCalledWith(env.weixinApiBase);
    expect(waitLogin).toHaveBeenCalledWith(env.weixinApiBase, "qr-123");
    expect(saveAuth).toHaveBeenCalledWith(env.dataDir, auth);
    expect(startPollLoop).toHaveBeenCalledWith(auth, env.dataDir, expect.any(Function));
  });
});
