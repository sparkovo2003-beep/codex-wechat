import { mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";

import { afterEach, describe, expect, it, vi } from "vitest";

import {
  extractTextMessages,
  handlePollResponse,
  loadSyncBuf,
} from "../../src/weixin/poller.js";

const tempRoots: string[] = [];

afterEach(async () => {
  vi.restoreAllMocks();
  await Promise.all(
    tempRoots.splice(0).map((tempRoot) =>
      rm(tempRoot, { recursive: true, force: true }),
    ),
  );
});

async function makeTempRoot(): Promise<string> {
  const tempRoot = await mkdtemp(path.join(os.tmpdir(), "weixin-poller-test-"));
  tempRoots.push(tempRoot);
  return tempRoot;
}

describe("weixin poller", () => {
  it("extractTextMessages returns every text message in a batch and preserves context tokens", () => {
    expect(
      extractTextMessages({
        msgs: [
          {
            from_user_id: "user-1@im.wechat",
            context_token: "ctx-1",
            item_list: [{ type: 1, text_item: { text: "hello" } }],
          },
          {
            from_user_id: "user-2@im.wechat",
            item_list: [{ type: 1, text_item: { text: "world" } }],
          },
          {
            from_user_id: "user-3@im.wechat",
            item_list: [{ type: 2 }],
          },
        ],
        get_updates_buf: "buf-1",
      }),
    ).toEqual([
      {
        peerId: "user-1@im.wechat",
        text: "hello",
        contextToken: "ctx-1",
        nextBuf: "buf-1",
      },
      {
        peerId: "user-2@im.wechat",
        text: "world",
        contextToken: undefined,
        nextBuf: "buf-1",
      },
    ]);
  });

  it("handlePollResponse persists the cursor only after all messages are handled", async () => {
    const tempRoot = await makeTempRoot();
    const handled: string[] = [];

    await expect(
      handlePollResponse(
        tempRoot,
        {
          msgs: [
            {
              from_user_id: "user-1@im.wechat",
              context_token: "ctx-1",
              item_list: [{ type: 1, text_item: { text: "first" } }],
            },
            {
              from_user_id: "user-2@im.wechat",
              item_list: [{ type: 1, text_item: { text: "second" } }],
            },
          ],
          get_updates_buf: "buf-2",
        },
        async (message) => {
          handled.push(message.text);
          expect(await loadSyncBuf(tempRoot)).toBe("");
        },
      ),
    ).resolves.toBe("buf-2");

    expect(handled).toEqual(["first", "second"]);
    await expect(loadSyncBuf(tempRoot)).resolves.toBe("buf-2");
  });

  it("handlePollResponse does not advance the cursor when a handler fails", async () => {
    const tempRoot = await makeTempRoot();

    await expect(
      handlePollResponse(
        tempRoot,
        {
          msgs: [
            {
              from_user_id: "user-1@im.wechat",
              item_list: [{ type: 1, text_item: { text: "first" } }],
            },
            {
              from_user_id: "user-2@im.wechat",
              item_list: [{ type: 1, text_item: { text: "second" } }],
            },
          ],
          get_updates_buf: "buf-3",
        },
        async (message) => {
          if (message.text === "second") {
            throw new Error("boom");
          }
        },
      ),
    ).rejects.toThrow("boom");

    await expect(loadSyncBuf(tempRoot)).resolves.toBe("");
  });
});
