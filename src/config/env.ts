import { z } from "zod";

const EnvSchema = z.object({
  WORKDIR: z.string().min(1),
  DATA_DIR: z.string().min(1),
  WEIXIN_API_BASE: z.string().url(),
  WEIXIN_CDN_BASE: z.string().url(),
  CODEX_BIN: z.string().min(1),
  CODEX_ARGS: z.string().default("exec"),
  CODEX_TIMEOUT_MS: z.coerce.number().int().positive().default(120000),
  CODEX_PROFILE: z.string().min(1).optional(),
  CODEX_MODEL: z.string().min(1).optional(),
  CODEX_VERBOSITY: z.enum(["low", "medium", "high"]).optional(),
});

export type AppEnv = {
  workdir: string;
  dataDir: string;
  weixinApiBase: string;
  weixinCdnBase: string;
  codexBin: string;
  codexArgs: string[];
  codexTimeoutMs: number;
  codexProfile?: string;
  codexModel?: string;
  codexVerbosity?: "low" | "medium" | "high";
};

export function loadEnv(
  input: Record<string, string | undefined> = process.env,
): AppEnv {
  const parsed = EnvSchema.parse(input);

  return {
    workdir: parsed.WORKDIR,
    dataDir: parsed.DATA_DIR,
    weixinApiBase: parsed.WEIXIN_API_BASE,
    weixinCdnBase: parsed.WEIXIN_CDN_BASE,
    codexBin: parsed.CODEX_BIN,
    codexArgs: parsed.CODEX_ARGS.split(" ").filter(Boolean),
    codexTimeoutMs: parsed.CODEX_TIMEOUT_MS,
    codexProfile: parsed.CODEX_PROFILE,
    codexModel: parsed.CODEX_MODEL,
    codexVerbosity: parsed.CODEX_VERBOSITY,
  };
}
