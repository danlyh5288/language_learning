import type { SQLiteDatabase } from "expo-sqlite";
import { TAG_COLORS } from "../../../shared/firebaseSchema";
import type { TagRecord, WordInput, WordListFilters } from "../../../shared/types";
import {
  buildWordSqlFilter,
  createId,
  createVocabTablesSql,
  mapBaseWordRow,
  mapTagRow,
  normalizeTagId,
  normalizeWordText,
  type SqlRow,
  type SqlValue,
  TAG_LIST_SQL,
} from "../../../shared/vocabulary";
import type {
  DeletedWordResult,
  MobileVocabularyLibrary,
  MobileWordRecord,
  RecordingReplacementResult,
  SavedRecordingInput,
  VocabDatabase,
  VocabularyRepositoryApi,
} from "./types";

const WORD_SELECT_SQL = `
  SELECT w.id, w.text, w.tag_id AS tagId, t.name AS tagName, t.color AS tagColor,
    w.tone_note AS toneNote, w.audio_uri AS recordingUri, w.audio_mime AS audioMimeType,
    w.audio_duration_ms AS audioDurationMs, CASE WHEN w.audio_uri IS NULL THEN 0 ELSE 1 END AS hasRecording,
    w.created_at AS createdAt, w.updated_at AS updatedAt
  FROM words w LEFT JOIN tags t ON t.id = w.tag_id
`;

export const createExpoDatabaseAdapter = (db: SQLiteDatabase): VocabDatabase => ({
  execAsync: (sql) => db.execAsync(sql),
  runAsync: (sql, params: SqlValue[] = []) => db.runAsync(sql, params),
  getAllAsync: <T>(sql: string, params: SqlValue[] = []) => db.getAllAsync<T>(sql, params),
  getFirstAsync: <T>(sql: string, params: SqlValue[] = []) => db.getFirstAsync<T>(sql, params),
});

export async function migrateVocabularyDb(db: VocabDatabase): Promise<void> {
  await db.execAsync(`
    ${createVocabTablesSql("audio_uri")}
    CREATE TABLE IF NOT EXISTS cloud_recording_uploads (
      id TEXT PRIMARY KEY, user_id TEXT NOT NULL, word_id TEXT NOT NULL, local_uri TEXT NOT NULL,
      storage_path TEXT NOT NULL, mime_type TEXT NOT NULL, duration_ms INTEGER NOT NULL,
      error TEXT, created_at TEXT NOT NULL, updated_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_cloud_recording_uploads_user_id ON cloud_recording_uploads(user_id);
    CREATE INDEX IF NOT EXISTS idx_cloud_recording_uploads_word_id ON cloud_recording_uploads(word_id);
  `);
}

export class VocabularyRepository implements VocabularyRepositoryApi {
  constructor(private readonly db: VocabDatabase) {}

  async loadVocabulary(): Promise<MobileVocabularyLibrary> {
    const [words, tags] = await Promise.all([this.listWords(), this.listTags()]);
    return { words, tags };
  }

  async listWords(filters: WordListFilters = {}): Promise<MobileWordRecord[]> {
    const { whereClause, params } = buildWordSqlFilter(filters);
    const rows = await this.db.getAllAsync<SqlRow>(
      `${WORD_SELECT_SQL} ${whereClause} ORDER BY datetime(w.updated_at) DESC, datetime(w.created_at) DESC`,
      params,
    );
    return rows.map(mapWordRow);
  }

  async listTags(): Promise<TagRecord[]> {
    return (await this.db.getAllAsync<SqlRow>(TAG_LIST_SQL)).map(mapTagRow);
  }

  async createTag(name: string): Promise<TagRecord> {
    const normalized = name.trim();
    if (!normalized) throw new Error("标签名称不能为空");

    const existing = await this.db.getFirstAsync<SqlRow>(
      "SELECT id, name, color, 0 AS wordCount FROM tags WHERE LOWER(name) = LOWER(?)",
      [normalized],
    );
    if (existing) return mapTagRow(existing);

    const id = createId();
    const color = TAG_COLORS[(await this.listTags()).length % TAG_COLORS.length];
    await this.db.runAsync("INSERT INTO tags (id, name, color, created_at) VALUES (?, ?, ?, ?)", [
      id,
      normalized,
      color,
      new Date().toISOString(),
    ]);
    return (
      (await this.listTags()).find((t) => t.id === id) ?? {
        id,
        name: normalized,
        color,
        wordCount: 0,
      }
    );
  }

  async createWord(input: WordInput): Promise<MobileWordRecord> {
    const id = createId();
    const now = new Date().toISOString();
    await this.db.runAsync(
      "INSERT INTO words (id, text, tag_id, tone_note, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)",
      [
        id,
        normalizeWordText(input.text),
        normalizeTagId(input.tagId),
        input.toneNote.trim(),
        now,
        now,
      ],
    );
    return this.requireWord(id);
  }

  async updateWord(id: string, input: WordInput): Promise<MobileWordRecord> {
    await this.requireWord(id);
    await this.db.runAsync(
      "UPDATE words SET text = ?, tag_id = ?, tone_note = ?, updated_at = ? WHERE id = ?",
      [
        normalizeWordText(input.text),
        normalizeTagId(input.tagId),
        input.toneNote.trim(),
        new Date().toISOString(),
        id,
      ],
    );
    return this.requireWord(id);
  }

  async deleteWord(id: string): Promise<DeletedWordResult> {
    const existing = await this.getAudioRow(id);
    if (!existing) return { recordingUri: null };
    await this.db.runAsync("DELETE FROM words WHERE id = ?", [id]);
    return { recordingUri: typeof existing.audio_uri === "string" ? existing.audio_uri : null };
  }

  async saveRecordingForWord(input: SavedRecordingInput): Promise<RecordingReplacementResult> {
    await this.requireWord(input.wordId);
    const oldRow = await this.getAudioRow(input.wordId);
    await this.db.runAsync(
      "UPDATE words SET audio_uri = ?, audio_mime = ?, audio_duration_ms = ?, updated_at = ? WHERE id = ?",
      [
        input.uri,
        input.mimeType,
        Math.max(0, Math.round(input.durationMs)),
        new Date().toISOString(),
        input.wordId,
      ],
    );
    return {
      word: await this.requireWord(input.wordId),
      oldRecordingUri: typeof oldRow?.audio_uri === "string" ? oldRow.audio_uri : null,
    };
  }

  private async requireWord(id: string): Promise<MobileWordRecord> {
    const row = await this.db.getFirstAsync<SqlRow>(`${WORD_SELECT_SQL} WHERE w.id = ?`, [id]);
    if (!row) throw new Error("词条不存在");
    return mapWordRow(row);
  }

  private getAudioRow = (id: string) =>
    this.db.getFirstAsync<SqlRow>("SELECT id, audio_uri FROM words WHERE id = ?", [id]);
}

const mapWordRow = (row: SqlRow): MobileWordRecord => ({
  ...mapBaseWordRow(row),
  recordingUri: row.recordingUri ? String(row.recordingUri) : null,
  audioMimeType: row.audioMimeType ? String(row.audioMimeType) : null,
});
