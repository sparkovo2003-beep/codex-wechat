import type { AppEnv } from "../config/env.js";
import type { RunnerOverrides, RunnerVerbosity } from "../session/types.js";

export type EffectiveRunnerConfig = {
  profile?: string;
  model?: string;
  timeoutMs: number;
  verbosity: RunnerVerbosity;
};

export function runnerDefaultsFromEnv(env: AppEnv): EffectiveRunnerConfig {
  return {
    profile: env.codexProfile,
    model: env.codexModel,
    timeoutMs: env.codexTimeoutMs,
    verbosity: env.codexVerbosity ?? "medium",
  };
}

export function validateRunnerOverrides(
  overrides: RunnerOverrides,
): RunnerOverrides {
  if (
    overrides.timeoutMs !== undefined &&
    (!Number.isInteger(overrides.timeoutMs) || overrides.timeoutMs <= 0)
  ) {
    throw new Error("timeoutMs must be a positive integer");
  }

  if (
    overrides.verbosity !== undefined &&
    !["low", "medium", "high"].includes(overrides.verbosity)
  ) {
    throw new Error("verbosity must be one of low, medium, or high");
  }

  return overrides;
}

export function resolveRunnerConfig(
  defaults: EffectiveRunnerConfig,
  overrides?: RunnerOverrides,
): EffectiveRunnerConfig {
  const safeOverrides = validateRunnerOverrides(overrides ?? {});

  return {
    profile: safeOverrides.profile ?? defaults.profile,
    model: safeOverrides.model ?? defaults.model,
    timeoutMs: safeOverrides.timeoutMs ?? defaults.timeoutMs,
    verbosity: safeOverrides.verbosity ?? defaults.verbosity,
  };
}

export function toCodexDynamicArgs(config: EffectiveRunnerConfig): string[] {
  const args: string[] = [];

  if (config.profile) {
    args.push("--profile", config.profile);
  }

  if (config.model) {
    args.push("--model", config.model);
  }

  args.push("--verbosity", config.verbosity);

  return args;
}
