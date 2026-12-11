import {
  type CloudSyncStatus,
  type HealthStatus,
  type TagRecord,
  UNTAGGED_FILTER_ID,
  type WordListFilters,
  type WordRecord,
} from "./types";

export type SqlValue = string | number | null;
export type SqlRow = Record<string, SqlValue>;

export const TAG_LIST_SQL = `
  SELECT t.id, t.name, t.color, COUNT(w.id) AS wordCount
  FROM tags t LEFT JOIN words w ON w.tag_id = t.id
  GROUP BY t.id, t.name, t.color ORDER BY LOWER(t.name)
`;

export const createVocabTablesSql = (audioColumn: "audio_path" | "audio_uri") => `
  PRAGMA foreign_keys = ON;
  CREATE TABLE IF NOT EXISTS tags (id TEXT PRIMARY KEY, name TEXT NOT NULL UNIQUE, color TEXT NOT NULL, created_at TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS words (
    id TEXT PRIMARY KEY, text TEXT NOT NULL, tag_id TEXT REFERENCES tags(id) ON DELETE SET NULL,
    tone_note TEXT NOT NULL DEFAULT '', ${audioColumn} TEXT, audio_mime TEXT, audio_duration_ms INTEGER,
    created_at TEXT NOT NULL, updated_at TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_words_text ON words(text);
  CREATE INDEX IF NOT EXISTS idx_words_tag_id ON words(tag_id);
  CREATE INDEX IF NOT EXISTS idx_words_updated_at ON words(updated_at);
`;

export function buildWordSqlFilter(filters: WordListFilters = {}): {
  whereClause: string;
  params: SqlValue[];
} {
  const where: string[] = [];
  const params: SqlValue[] = [];
  const q = filters.query?.trim() ?? "";

  if (filters.tagId === UNTAGGED_FILTER_ID) where.push("w.tag_id IS NULL");
  else if (filters.tagId) {
    where.push("w.tag_id = ?");
    params.push(filters.tagId);
  }

  if (q.startsWith("#")) {
    const tagQ = q.slice(1).trim();
    if (tagQ) {
      where.push("LOWER(t.name) LIKE LOWER(?)");
      params.push(`%${tagQ}%`);
    }
  } else if (q) {
    where.push(
      "(LOWER(w.text) LIKE LOWER(?) OR LOWER(w.tone_note) LIKE LOWER(?) OR LOWER(t.name) LIKE LOWER(?))",
    );
    params.push(`%${q}%`, `%${q}%`, `%${q}%`);
  }

  return { whereClause: where.length ? `WHERE ${where.join(" AND ")}` : "", params };
}

export const mapTagRow = (row: SqlRow): TagRecord => ({
  id: String(row.id),
  name: String(row.name),
  color: String(row.color),
  wordCount: Number(row.wordCount ?? 0),
});

export const mapBaseWordRow = (row: SqlRow): WordRecord => ({
  id: String(row.id),
  text: String(row.text),
  tagId: row.tagId ? String(row.tagId) : null,
  tagName: row.tagName ? String(row.tagName) : null,
  tagColor: row.tagColor ? String(row.tagColor) : null,
  toneNote: String(row.toneNote ?? ""),
  audioDurationMs: row.audioDurationMs == null ? null : Number(row.audioDurationMs),
  hasRecording: Number(row.hasRecording) === 1,
  createdAt: String(row.createdAt),
  updatedAt: String(row.updatedAt),
});

export function filterWords<T extends WordRecord>(words: T[], filters: WordListFilters = {}): T[] {
  return words
    .filter((w) => matchesWordFilters(w, filters))
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

export function matchesWordFilters(word: WordRecord, filters: WordListFilters = {}): boolean {
  const q = filters.query?.trim() ?? "";
  const lower = q.toLowerCase();
  if (filters.tagId === UNTAGGED_FILTER_ID && word.tagId !== null) return false;
  if (filters.tagId && filters.tagId !== UNTAGGED_FILTER_ID && word.tagId !== filters.tagId)
    return false;
  if (q.startsWith("#")) {
    const tagQ = q.slice(1).trim().toLowerCase();
    return !tagQ || (word.tagName ?? "").toLowerCase().includes(tagQ);
  }
  return (
    !lower ||
    word.text.toLowerCase().includes(lower) ||
    word.toneNote.toLowerCase().includes(lower) ||
    (word.tagName ?? "").toLowerCase().includes(lower)
  );
}

export function normalizeWordText(text: string): string {
  const trimmed = text.trim();
  if (!trimmed) throw new Error("词条不能为空");
  return trimmed;
}

export const normalizeTagId = (tagId: string | null): string | null =>
  tagId?.trim() ? tagId : null;
export const createId = (): string =>
  globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(16).slice(2)}`;
export const errorMessage = (caught: unknown): string =>
  caught instanceof Error ? caught.message : "操作失败";
export const errorCode = (caught: unknown): string | null =>
  typeof caught === "object" &&
  caught !== null &&
  "code" in caught &&
  typeof (caught as { code?: unknown }).code === "string"
    ? (caught as { code: string }).code
    : null;

export function formatDuration(ms: number | null | undefined): string {
  if (!ms || ms <= 0) return "0:00";
  const totalSeconds = Math.max(0, Math.round(ms / 1000));
  return `${Math.floor(totalSeconds / 60)}:${(totalSeconds % 60).toString().padStart(2, "0")}`;
}

export function summarizeHealthStatus(statuses: HealthStatus[]): HealthStatus {
  for (const s of ["down", "degraded", "unknown"] as const) if (statuses.includes(s)) return s;
  return "ok";
}

export const createLocalCloudStatus = (isOnline = true): CloudSyncStatus => ({
  mode: "local",
  user: null,
  isEntitled: false,
  isEnabled: false,
  isOnline,
  isSyncing: false,
  pendingRecordingUploads: 0,
  lastSyncError: null,
});
