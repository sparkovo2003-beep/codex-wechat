export type HistoryEntry = {
  role: "user" | "assistant";
  text: string;
  ts: number;
};

export type RunnerVerbosity = "low" | "medium" | "high";

export type RunnerOverrides = {
  profile?: string;
  model?: string;
  timeoutMs?: number;
  verbosity?: RunnerVerbosity;
};

export type SessionRecord = {
  peerId: string;
  wechatContextToken?: string;
  mode: "read_only" | "execute";
  executionAuthorized?: boolean;
  runnerConfig?: RunnerOverrides;
  history: HistoryEntry[];
  lastRun: {
    status: "ok" | "error" | "timeout";
    startedAt: number;
    finishedAt: number;
    summary: string;
  } | null;
};
