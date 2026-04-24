import { mkdtemp, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";

import { afterEach, describe, expect, it, vi } from "vitest";

import { sendImageFile, sendFileAttachment } from "../../src/weixin/media.js";

const tempRoots: string[] = [];

afterEach(async () => {
  vi.unstubAllGlobals();
  await Promise.all(
    tempRoots.splice(0).map((tempRoot) =>
      rm(tempRoot, { recursive: true, force: true }),
    ),
  );
});

async function makeTempFile(name: string, content: Buffer): Promise<string> {
  const tempRoot = await mkdtemp(path.join(os.tmpdir(), "weixin-media-test-"));
  tempRoots.push(tempRoot);
  const filePath = path.join(tempRoot, name);
  await writeFile(filePath, content);
  return filePath;
}

describe("weixin media", () => {
  it("uploads and sends an image message", async () => {
    const filePath = await makeTempFile("photo.png", Buffer.from("fake-image"));
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({ ret: 0, upload_param: "upload-param-1" }),
      })
      .mockResolvedValueOnce({
        status: 200,
        headers: new Headers({ "x-encrypted-param": "download-param-1" }),
        text: async () => "",
      })
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({ ret: 0 }),
      });
    vi.stubGlobal("fetch", fetchMock);

    await sendImageFile(
      {
        apiBaseUrl: "https://ilinkai.weixin.qq.com",
        cdnBaseUrl: "https://novac2c.cdn.weixin.qq.com/c2c",
        botToken: "token-1",
        workdir: "D:\\微信接入项目",
      },
      "user@im.wechat",
      filePath,
      "ctx-1",
    );

    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect(fetchMock.mock.calls[0]?.[0]).toBe(
      "https://ilinkai.weixin.qq.com/ilink/bot/getuploadurl",
    );
    expect(String(fetchMock.mock.calls[1]?.[0])).toContain(
      "https://novac2c.cdn.weixin.qq.com/c2c/upload",
    );
    const mediaBody = JSON.parse(
      String((fetchMock.mock.calls[2]?.[1] as RequestInit).body),
    ) as {
      msg: {
        item_list: Array<{
          type: number;
          image_item: {
            media: { encrypt_query_param: string; aes_key: string; encrypt_type: number };
            mid_size: number;
          };
        }>;
        context_token: string;
      };
    };

    expect(mediaBody.msg.context_token).toBe("ctx-1");
    expect(mediaBody.msg.item_list[0]?.type).toBe(2);
    expect(mediaBody.msg.item_list[0]?.image_item.media.encrypt_query_param).toBe(
      "download-param-1",
    );
    expect(mediaBody.msg.item_list[0]?.image_item.media.encrypt_type).toBe(1);
    expect(mediaBody.msg.item_list[0]?.image_item.media.aes_key).toEqual(
      expect.any(String),
    );
    expect(mediaBody.msg.item_list[0]?.image_item.media.aes_key).toHaveLength(44);
  });

  it("accepts an absolute path wrapped in angle brackets", async () => {
    const filePath = await makeTempFile("photo.png", Buffer.from("fake-image"));
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({ ret: 0, upload_param: "upload-param-1" }),
      })
      .mockResolvedValueOnce({
        status: 200,
        headers: new Headers({ "x-encrypted-param": "download-param-1" }),
        text: async () => "",
      })
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({ ret: 0 }),
      });
    vi.stubGlobal("fetch", fetchMock);

    await expect(
      sendImageFile(
        {
          apiBaseUrl: "https://ilinkai.weixin.qq.com",
          cdnBaseUrl: "https://novac2c.cdn.weixin.qq.com/c2c",
          botToken: "token-1",
          workdir: "D:\\微信接入项目",
        },
        "user@im.wechat",
        `<${filePath}>`,
        "ctx-1",
      ),
    ).resolves.toBeUndefined();
  });

  it("uploads and sends a file attachment message", async () => {
    const filePath = await makeTempFile("spec.pdf", Buffer.from("fake-pdf"));
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({ ret: 0, upload_param: "upload-param-1" }),
      })
      .mockResolvedValueOnce({
        status: 200,
        headers: new Headers({ "x-encrypted-param": "download-param-1" }),
        text: async () => "",
      })
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({ ret: 0 }),
      });
    vi.stubGlobal("fetch", fetchMock);

    await sendFileAttachment(
      {
        apiBaseUrl: "https://ilinkai.weixin.qq.com",
        cdnBaseUrl: "https://novac2c.cdn.weixin.qq.com/c2c",
        botToken: "token-1",
        workdir: "D:\\微信接入项目",
      },
      "user@im.wechat",
      filePath,
      "ctx-1",
    );

    const mediaBody = JSON.parse(
      String((fetchMock.mock.calls[2]?.[1] as RequestInit).body),
    ) as {
      msg: {
        item_list: Array<{
          type: number;
          file_item: {
            file_name: string;
            len: string;
            media: { encrypt_query_param: string; aes_key: string; encrypt_type: number };
          };
        }>;
      };
    };

    expect(mediaBody.msg.item_list[0]?.type).toBe(4);
    expect(mediaBody.msg.item_list[0]?.file_item.file_name).toBe("spec.pdf");
    expect(mediaBody.msg.item_list[0]?.file_item.len).toBe("8");
    expect(mediaBody.msg.item_list[0]?.file_item.media.encrypt_query_param).toBe(
      "download-param-1",
    );
  });
});
