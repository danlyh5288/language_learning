import type { SqlRow } from "../../../shared/vocabulary";
import type { VocabDatabase } from "./types";

export type QueuedUploadEntry = {
  id: string;
  wordId: string;
  uri: string;
  storagePath: string;
  mimeType: string;
  durationMs: number;
  now: string;
};

export const enqueueUpload = (db: VocabDatabase, uid: string, upload: QueuedUploadEntry) =>
  db.runAsync(
    "INSERT OR REPLACE INTO cloud_recording_uploads (id, user_id, word_id, local_uri, storage_path, mime_type, duration_ms, error, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, NULL, ?, ?)",
    [
      upload.id,
      uid,
      upload.wordId,
      upload.uri,
      upload.storagePath,
      upload.mimeType,
      Math.max(0, Math.round(upload.durationMs)),
      upload.now,
      upload.now,
    ],
  );

export const replaceQueuedForWord = async (
  db: VocabDatabase,
  uid: string,
  upload: QueuedUploadEntry,
) => {
  await enqueueUpload(db, uid, upload);
  await db.runAsync(
    "DELETE FROM cloud_recording_uploads WHERE user_id = ? AND word_id = ? AND id != ?",
    [uid, upload.wordId, upload.id],
  );
};

export const listQueued = (db: VocabDatabase, uid: string) =>
  db.getAllAsync<SqlRow>(
    "SELECT * FROM cloud_recording_uploads WHERE user_id = ? ORDER BY datetime(created_at) ASC",
    [uid],
  );

export const getQueuedForWord = (db: VocabDatabase, uid: string, wordId: string) =>
  db.getFirstAsync<SqlRow>(
    "SELECT * FROM cloud_recording_uploads WHERE user_id = ? AND word_id = ? ORDER BY datetime(updated_at) DESC LIMIT 1",
    [uid, wordId],
  );

export const countQueued = async (db: VocabDatabase, uid: string): Promise<number> => {
  const row = await db.getFirstAsync<SqlRow>(
    "SELECT COUNT(*) AS count FROM cloud_recording_uploads WHERE user_id = ?",
    [uid],
  );
  return Number(row?.count ?? 0);
};

export const deleteQueuedUpload = (db: VocabDatabase, uid: string, id: string) =>
  db.runAsync("DELETE FROM cloud_recording_uploads WHERE id = ? AND user_id = ?", [id, uid]);

export const markQueuedUploadError = (
  db: VocabDatabase,
  uid: string,
  id: string,
  error: string,
  updatedAt: string,
) =>
  db.runAsync(
    "UPDATE cloud_recording_uploads SET error = ?, updated_at = ? WHERE id = ? AND user_id = ?",
    [error, updatedAt, id, uid],
  );
