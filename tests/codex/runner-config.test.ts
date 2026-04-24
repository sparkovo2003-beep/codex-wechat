import { describe, expect, it } from "vitest";

import {
  resolveRunnerConfig,
  toCodexDynamicArgs,
  validateRunnerOverrides,
} from "../../src/codex/runner-config.js";

describe("resolveRunnerConfig", () => {
  it("prefers per-contact overrides over environment defaults", () => {
    const effective = resolveRunnerConfig(
      {
        profile: "default",
        model: "gpt-5.4-mini",
        timeoutMs: 120000,
        verbosity: "medium",
      },
      {
        model: "gpt-5.4",
        verbosity: "high",
      },
    );

    expect(effective).toEqual({
      profile: "default",
      model: "gpt-5.4",
      timeoutMs: 120000,
      verbosity: "high",
    });
  });

  it("rejects invalid override values", () => {
    expect(() =>
      validateRunnerOverrides({ timeoutMs: 0 }),
    ).toThrow("timeoutMs must be a positive integer");
  });

  it("maps effective settings into controlled CLI args", () => {
    expect(
      toCodexDynamicArgs({
        profile: "custom",
        model: "gpt-5.4-mini",
        timeoutMs: 180000,
        verbosity: "low",
      }),
    ).toEqual([
      "--profile",
      "custom",
      "--model",
      "gpt-5.4-mini",
    ]);
  });

  it("treats the default profile as the CLI default and does not pass it through", () => {
    expect(
      toCodexDynamicArgs({
        profile: "default",
        model: "gpt-5.4-mini",
        timeoutMs: 180000,
        verbosity: "medium",
      }),
    ).toEqual(["--model", "gpt-5.4-mini"]);
  });
});
