import path from "node:path";

import { readJson, writeJson } from "../util/fs.js";
import type { SessionRecord } from "./types.js";

export function sessionFile(dataDir: string, peerId: string): string {
  const encodedPeerId = Buffer.from(peerId, "utf8").toString("base64url");
  return path.join(dataDir, "sessions", `${encodedPeerId}.json`);
}

export function loadSession(
  dataDir: string,
  peerId: string,
): Promise<SessionRecord | null> {
  return readJson<SessionRecord>(sessionFile(dataDir, peerId));
}

export function saveSession(
  dataDir: string,
  session: SessionRecord,
): Promise<void> {
  return writeJson(sessionFile(dataDir, session.peerId), session);
}

export async function upsertSession(
  dataDir: string,
  peerId: string,
  patch: Partial<SessionRecord>,
): Promise<SessionRecord> {
  const current = await loadSession(dataDir, peerId);
  const base: SessionRecord = {
    peerId,
    mode: "read_only",
    history: [],
    lastRun: null,
  };
  const next: SessionRecord = {
    ...(current ?? base),
    ...patch,
    peerId,
  };

  await saveSession(dataDir, next);
  return next;
}
