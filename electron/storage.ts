import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import initSqlJs, { type Database } from "sql.js";
import { extensionForMimeType, TAG_COLORS } from "../shared/firebaseSchema";
import type {
  RecordingReadResult,
  RecordingSaveInput,
  TagRecord,
  VocabularyLibrary,
  WordInput,
  WordListFilters,
  WordRecord,
} from "../shared/types";
import {
  buildWordSqlFilter,
  createVocabTablesSql,
  mapBaseWordRow,
  mapTagRow,
  normalizeTagId,
  normalizeWordText,
  type SqlRow,
  type SqlValue,
  TAG_LIST_SQL,
} from "../shared/vocabulary";

const WORD_SELECT_SQL = `
  SELECT w.id, w.text, w.tag_id AS tagId, t.name AS tagName, t.color AS tagColor,
    w.tone_note AS toneNote, w.audio_duration_ms AS audioDurationMs,
    CASE WHEN w.audio_path IS NULL THEN 0 ELSE 1 END AS hasRecording,
    w.created_at AS createdAt, w.updated_at AS updatedAt
  FROM words w LEFT JOIN tags t ON t.id = w.tag_id
`;

const MIME_BY_EXT: Record<string, string> = {
  ".webm": "audio/webm",
  ".ogg": "audio/ogg",
  ".m4a": "audio/mp4",
  ".mp4": "audio/mp4",
  ".wav": "audio/wav",
};

export class VocabularyStore {
  constructor(
    private readonly db: Database,
    private readonly dbPath: string,
    private readonly recordingsDir: string,
  ) {
    this.db.run(createVocabTablesSql("audio_path"));
    this.persist();
  }

  loadVocabulary(): VocabularyLibrary {
    return { words: this.listWords(), tags: this.listTags() };
  }

  listWords(filters: WordListFilters = {}): WordRecord[] {
    const { whereClause, params } = buildWordSqlFilter(filters);
    return this.select(
      `${WORD_SELECT_SQL} ${whereClause} ORDER BY datetime(w.updated_at) DESC, datetime(w.created_at) DESC`,
      params,
    ).map(mapBaseWordRow);
  }

  getWord(id: string): WordRecord | null {
    const row = this.select(`${WORD_SELECT_SQL} WHERE w.id = ?`, [id])[0];
    return row ? mapBaseWordRow(row) : null;
  }

  createWord(input: WordInput): WordRecord {
    const id = crypto.randomUUID();
    const now = new Date().toISOString();
    this.run(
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
    this.persist();
    return this.requireWord(id);
  }

  updateWord(id: string, input: WordInput): WordRecord {
    this.requireWord(id);
    this.run("UPDATE words SET text = ?, tag_id = ?, tone_note = ?, updated_at = ? WHERE id = ?", [
      normalizeWordText(input.text),
      normalizeTagId(input.tagId),
      input.toneNote.trim(),
      new Date().toISOString(),
      id,
    ]);
    this.persist();
    return this.requireWord(id);
  }

  deleteWord(id: string): void {
    const existing = this.getWordStorageRow(id);
    if (!existing) return;
    this.run("DELETE FROM words WHERE id = ?", [id]);
    this.persist();
    this.removeRecordingFile(existing.audio_path);
  }

  listTags(): TagRecord[] {
    return this.select(TAG_LIST_SQL).map(mapTagRow);
  }

  createTag(name: string): TagRecord {
    const normalizedName = name.trim();
    if (!normalizedName) throw new Error("标签名称不能为空");

    const existing = this.select(
      "SELECT id, name, color, 0 AS wordCount FROM tags WHERE LOWER(name) = LOWER(?)",
      [normalizedName],
    )[0];
    if (existing) return mapTagRow(existing);

    const id = crypto.randomUUID();
    const color = TAG_COLORS[this.listTags().length % TAG_COLORS.length];
    this.run("INSERT INTO tags (id, name, color, created_at) VALUES (?, ?, ?, ?)", [
      id,
      normalizedName,
      color,
      new Date().toISOString(),
    ]);
    this.persist();
    return (
      this.listTags().find((t) => t.id === id) ?? { id, name: normalizedName, color, wordCount: 0 }
    );
  }

  saveRecording(input: RecordingSaveInput): WordRecord {
    this.requireWord(input.wordId);
    fs.mkdirSync(this.recordingsDir, { recursive: true });
    const filePath = path.join(
      this.recordingsDir,
      `${input.wordId}-${Date.now()}.${extensionForMimeType(input.mimeType)}`,
    );
    const oldPath = this.getWordStorageRow(input.wordId)?.audio_path ?? null;

    fs.writeFileSync(filePath, Buffer.from(input.audioBuffer));
    this.run(
      "UPDATE words SET audio_path = ?, audio_mime = ?, audio_duration_ms = ?, updated_at = ? WHERE id = ?",
      [
        filePath,
        input.mimeType,
        Math.max(0, Math.round(input.durationMs)),
        new Date().toISOString(),
        input.wordId,
      ],
    );
    this.persist();
    if (oldPath && oldPath !== filePath) this.removeRecordingFile(oldPath);
    return this.requireWord(input.wordId);
  }

  getRecordingPath(wordId: string): string | null {
    const audioPath = this.getWordStorageRow(wordId)?.audio_path;
    return typeof audioPath === "string" && fs.existsSync(audioPath) ? audioPath : null;
  }

  getPlaybackUrl(wordId: string): string | null {
    const word = this.getWord(wordId);
    return word?.hasRecording && this.getRecordingPath(wordId)
      ? `recording://local/${encodeURIComponent(wordId)}?v=${encodeURIComponent(word.updatedAt)}`
      : null;
  }

  readRecording(wordId: string): RecordingReadResult | null {
    const row = this.getWordStorageRow(wordId);
    if (typeof row?.audio_path !== "string" || !fs.existsSync(row.audio_path)) return null;
    const buf = fs.readFileSync(row.audio_path);
    return {
      audioBuffer: buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength),
      mimeType:
        (typeof row.audio_mime === "string" && row.audio_mime) ||
        MIME_BY_EXT[path.extname(row.audio_path).toLowerCase()] ||
        "application/octet-stream",
    };
  }

  private select(sql: string, params: SqlValue[] = []): SqlRow[] {
    const stmt = this.db.prepare(sql);
    const rows: SqlRow[] = [];
    try {
      if (params.length) stmt.bind(params);
      while (stmt.step()) rows.push(stmt.getAsObject() as SqlRow);
    } finally {
      stmt.free();
    }
    return rows;
  }

  private run(sql: string, params: SqlValue[] = []): void {
    const stmt = this.db.prepare(sql);
    try {
      if (params.length) stmt.bind(params);
      stmt.step();
    } finally {
      stmt.free();
    }
  }

  private persist(): void {
    fs.mkdirSync(path.dirname(this.dbPath), { recursive: true });
    fs.writeFileSync(this.dbPath, Buffer.from(this.db.export()));
  }

  private requireWord(id: string): WordRecord {
    const word = this.getWord(id);
    if (!word) throw new Error("词条不存在");
    return word;
  }

  private getWordStorageRow(id: string): SqlRow | null {
    return (
      this.select("SELECT id, audio_path, audio_mime FROM words WHERE id = ?", [id])[0] ?? null
    );
  }

  private removeRecordingFile(filePath: SqlValue): void {
    if (typeof filePath !== "string") return;
    const resolved = path.resolve(filePath);
    if (resolved.startsWith(path.resolve(this.recordingsDir)) && fs.existsSync(resolved))
      fs.rmSync(resolved, { force: true });
  }
}

export async function createVocabularyStore(userDataPath: string): Promise<VocabularyStore> {
  const SQL = await initSqlJs({
    locateFile: (file) => path.join(__dirname, "..", "..", "node_modules", "sql.js", "dist", file),
  });
  const dataDir = path.join(userDataPath, "data");
  const dbPath = path.join(dataDir, "vocabulary.sqlite");
  return new VocabularyStore(
    fs.existsSync(dbPath) ? new SQL.Database(fs.readFileSync(dbPath)) : new SQL.Database(),
    dbPath,
    path.join(dataDir, "recordings"),
  );
}
