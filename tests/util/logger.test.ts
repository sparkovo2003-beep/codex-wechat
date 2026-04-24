import { afterEach, describe, expect, it, vi } from "vitest";

import { emit } from "../../src/util/logger.js";

describe("logger emit", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("always includes the fields key when omitted", () => {
    const logSpy = vi.spyOn(console, "log").mockImplementation(() => {});

    emit("info", "hello");

    expect(logSpy).toHaveBeenCalledTimes(1);

    const payload = JSON.parse(logSpy.mock.calls[0][0] as string) as {
      ts: string;
      level: string;
      message: string;
      fields: null;
    };

    expect(payload.level).toBe("info");
    expect(payload.message).toBe("hello");
    expect(payload.ts).toEqual(expect.any(String));
    expect(payload).toHaveProperty("fields");
    expect(payload.fields).toBeNull();
  });
});
