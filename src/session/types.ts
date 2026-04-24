export type HistoryEntry = {
  role: "user" | "assistant";
  text: string;
  ts: number;
};

export type SessionRecord = {
  peerId: string;
  wechatContextToken?: string;
  mode: "read_only";
  history: HistoryEntry[];
  lastRun: {
    status: "ok" | "error" | "timeout";
    startedAt: number;
    finishedAt: number;
    summary: string;
  } | null;
};
