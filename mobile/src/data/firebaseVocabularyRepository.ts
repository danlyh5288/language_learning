import auth from "@react-native-firebase/auth";
import firestore from "@react-native-firebase/firestore";
import storage from "@react-native-firebase/storage";
import {
  buildCloudVocabulary,
  cloudTagToRecord,
  createCoalescedSubscription,
  extensionForMimeType,
  recordingStoragePath,
  TAG_COLORS,
  userTagsPath,
  userWordsPath,
  type CloudTagDocument,
  type CloudWordDocument,
} from "../../../shared/firebaseSchema";
import type {
  AuthInput,
  AuthState,
  CloudSyncStatus,
  CloudUser,
  TagRecord,
  WordInput,
  WordListFilters,
} from "../../../shared/types";
import {
  createId,
  errorMessage,
  filterWords,
  normalizeTagId,
  normalizeWordText,
  type SqlRow,
} from "../../../shared/vocabulary";
import type {
  DeletedWordResult,
  MobileVocabularyLibrary,
  MobileWordRecord,
  RecordingReplacementResult,
  RepositoryChangeListener,
  RepositoryUnsubscribe,
  SavedRecordingInput,
  VocabDatabase,
  VocabularyRepositoryApi,
} from "./types";

const mapUser = (
  u: { uid: string; email: string | null; emailVerified: boolean } | null,
): CloudUser | null => (u ? { uid: u.uid, email: u.email, emailVerified: u.emailVerified } : null);

const requireUid = (u: { uid: string } | null) => {
  if (!u) throw new Error("请先登录后再使用云同步");
  return u.uid;
};

const enqueueUpload = (
  db: VocabDatabase,
  uid: string,
  u: {
    id: string;
    wordId: string;
    uri: string;
    storagePath: string;
    mimeType: string;
    durationMs: number;
    now: string;
  },
) =>
  db.runAsync(
    "INSERT OR REPLACE INTO cloud_recording_uploads (id, user_id, word_id, local_uri, storage_path, mime_type, duration_ms, error, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, NULL, ?, ?)",
    [
      u.id,
      uid,
      u.wordId,
      u.uri,
      u.storagePath,
      u.mimeType,
      Math.max(0, Math.round(u.durationMs)),
      u.now,
      u.now,
    ],
  );

const listQueued = (db: VocabDatabase, uid: string) =>
  db.getAllAsync<SqlRow>("SELECT * FROM cloud_recording_uploads WHERE user_id = ?", [uid]);

const getQueuedForWord = (db: VocabDatabase, uid: string, wordId: string) =>
  db.getFirstAsync<SqlRow>(
    "SELECT * FROM cloud_recording_uploads WHERE user_id = ? AND word_id = ? ORDER BY datetime(updated_at) DESC LIMIT 1",
    [uid, wordId],
  );

export class FirebaseMobileSession {
  private readonly auth = auth();
  constructor(private readonly queueDb: VocabDatabase) {}

  getCurrentUser = (): CloudUser | null => mapUser(this.auth.currentUser);

  async signIn(input: AuthInput): Promise<AuthState> {
    return {
      user: mapUser(
        (await this.auth.signInWithEmailAndPassword(input.email.trim(), input.password)).user,
      ),
    };
  }

  async signUp(input: AuthInput): Promise<AuthState> {
    const { user } = await this.auth.createUserWithEmailAndPassword(
      input.email.trim(),
      input.password,
    );
    await user.sendEmailVerification().catch(() => undefined);
    return { user: mapUser(user) };
  }

  async sendVerificationEmail(): Promise<AuthState> {
    const user = this.auth.currentUser;
    if (!user) throw new Error("请先登录后再发送验证邮件");
    await user.sendEmailVerification();
    return { user: mapUser(user) };
  }

  async signOut(): Promise<AuthState> {
    await this.auth.signOut();
    return { user: null };
  }

  async getStatus(isEnabled: boolean): Promise<CloudSyncStatus> {
    const user = this.getCurrentUser();
    const row = user
      ? await this.queueDb.getFirstAsync<SqlRow>(
          "SELECT COUNT(*) AS count FROM cloud_recording_uploads WHERE user_id = ?",
          [user.uid],
        )
      : null;
    return {
      mode: isEnabled ? "cloud" : "local",
      user,
      isEntitled: Boolean(user),
      isEnabled,
      isOnline: true,
      isSyncing: false,
      pendingRecordingUploads: Number(row?.count ?? 0),
      lastSyncError: null,
    };
  }
}

export class FirebaseVocabularyRepository implements VocabularyRepositoryApi {
  private readonly auth = auth();
  private readonly firestore = firestore();
  private readonly storage = storage();
  constructor(private readonly queueDb: VocabDatabase) {}

  subscribe(listener: RepositoryChangeListener): RepositoryUnsubscribe {
    const uid = requireUid(this.auth.currentUser);
    const sub = (path: string) => (onNext: () => void, onError: () => void) =>
      this.firestore.collection(path).where("deletedAt", "==", null).onSnapshot(onNext, onError);
    return createCoalescedSubscription([sub(userTagsPath(uid)), sub(userWordsPath(uid))], listener);
  }

  async loadVocabulary(): Promise<MobileVocabularyLibrary> {
    const uid = requireUid(this.auth.currentUser);
    await this.processRecordingQueue().catch(() => undefined);
    const [tagSnap, wordSnap, queued] = await Promise.all([
      this.firestore.collection(userTagsPath(uid)).where("deletedAt", "==", null).get(),
      this.firestore.collection(userWordsPath(uid)).where("deletedAt", "==", null).get(),
      listQueued(this.queueDb, uid),
    ]);
    const queuedByWord = new Map(queued.map((u) => [String(u.word_id), u]));
    return buildCloudVocabulary(tagSnap.docs, wordSnap.docs, (word, data) => {
      const q = queuedByWord.get(word.id);
      return {
        ...word,
        recordingUri: q ? String(q.local_uri) : null,
        audioMimeType: q ? String(q.mime_type) : (data.recording?.mimeType ?? null),
        hasRecording: word.hasRecording || Boolean(q),
        audioDurationMs: q ? Number(q.duration_ms) : word.audioDurationMs,
        recordingUploadStatus: q ? (q.error ? "failed" : "queued") : word.recordingUploadStatus,
      };
    });
  }

  listWords = async (filters: WordListFilters = {}): Promise<MobileWordRecord[]> =>
    filterWords((await this.loadVocabulary()).words, filters);
  listTags = async (): Promise<TagRecord[]> => (await this.loadVocabulary()).tags;

  async createTag(name: string): Promise<TagRecord> {
    const uid = requireUid(this.auth.currentUser);
    const normalized = name.trim();
    if (!normalized) throw new Error("标签名称不能为空");
    const tags = await this.listTags();
    const existing = tags.find((t) => t.name.toLowerCase() === normalized.toLowerCase());
    if (existing) return existing;

    const now = new Date().toISOString();
    const id = createId();
    const tagDoc: CloudTagDocument = {
      name: normalized,
      color: TAG_COLORS[tags.length % TAG_COLORS.length],
      createdAt: now,
      updatedAt: now,
      deletedAt: null,
    };
    await this.firestore.doc(`${userTagsPath(uid)}/${id}`).set(tagDoc);
    return cloudTagToRecord(id, tagDoc, 0, true);
  }

  async createWord(input: WordInput): Promise<MobileWordRecord> {
    const uid = requireUid(this.auth.currentUser);
    const now = new Date().toISOString();
    const id = createId();
    const wordDoc: CloudWordDocument = {
      text: normalizeWordText(input.text),
      tagId: normalizeTagId(input.tagId),
      toneNote: input.toneNote.trim(),
      recording: null,
      createdAt: now,
      updatedAt: now,
      deletedAt: null,
    };
    await this.firestore.doc(`${userWordsPath(uid)}/${id}`).set(wordDoc);
    return this.requireWord(id);
  }

  async updateWord(id: string, input: WordInput): Promise<MobileWordRecord> {
    const uid = requireUid(this.auth.currentUser);
    await this.firestore.doc(`${userWordsPath(uid)}/${id}`).update({
      text: normalizeWordText(input.text),
      tagId: normalizeTagId(input.tagId),
      toneNote: input.toneNote.trim(),
      updatedAt: new Date().toISOString(),
    });
    return this.requireWord(id);
  }

  async deleteWord(id: string): Promise<DeletedWordResult> {
    const uid = requireUid(this.auth.currentUser);
    const queued = await getQueuedForWord(this.queueDb, uid, id);
    const now = new Date().toISOString();
    await this.firestore
      .doc(`${userWordsPath(uid)}/${id}`)
      .update({ deletedAt: now, updatedAt: now });
    return { recordingUri: queued ? String(queued.local_uri) : null };
  }

  async saveRecordingForWord(input: SavedRecordingInput): Promise<RecordingReplacementResult> {
    const uid = requireUid(this.auth.currentUser);
    const id = `${uid}-${input.wordId}-${createId()}`;
    const old = await getQueuedForWord(this.queueDb, uid, input.wordId);
    await enqueueUpload(this.queueDb, uid, {
      id,
      wordId: input.wordId,
      uri: input.uri,
      mimeType: input.mimeType,
      durationMs: input.durationMs,
      storagePath: recordingStoragePath(
        uid,
        input.wordId,
        id,
        extensionForMimeType(input.mimeType),
      ),
      now: new Date().toISOString(),
    });
    await this.processRecordingQueue().catch(() => undefined);
    return {
      word: await this.requireWord(input.wordId),
      oldRecordingUri: typeof old?.local_uri === "string" ? old.local_uri : null,
    };
  }

  async processRecordingQueue(): Promise<void> {
    const uid = requireUid(this.auth.currentUser);
    for (const u of await listQueued(this.queueDb, uid)) {
      try {
        await this.storage
          .ref(String(u.storage_path))
          .putFile(String(u.local_uri), { contentType: String(u.mime_type) });
        const now = new Date().toISOString();
        await this.firestore.doc(`${userWordsPath(uid)}/${String(u.word_id)}`).update({
          recording: {
            storagePath: String(u.storage_path),
            mimeType: String(u.mime_type),
            durationMs: Number(u.duration_ms),
            uploadedAt: now,
          },
          updatedAt: now,
        });
        await this.queueDb.runAsync(
          "DELETE FROM cloud_recording_uploads WHERE id = ? AND user_id = ?",
          [String(u.id), uid],
        );
      } catch (caught) {
        await this.queueDb.runAsync(
          "UPDATE cloud_recording_uploads SET error = ?, updated_at = ? WHERE id = ? AND user_id = ?",
          [errorMessage(caught), new Date().toISOString(), String(u.id), uid],
        );
      }
    }
  }

  async importLocalLibrary(localRepository: VocabularyRepositoryApi): Promise<void> {
    const uid = requireUid(this.auth.currentUser);
    const userDoc = this.firestore.doc(`users/${uid}`);
    if ((await userDoc.get()).data()?.libraryInitialized) return;

    const [tags, words] = await Promise.all([
      localRepository.listTags(),
      localRepository.listWords(),
    ]);
    const now = new Date().toISOString();
    await Promise.all(
      tags.map((t) =>
        this.firestore.doc(`${userTagsPath(uid)}/${t.id}`).set({
          name: t.name,
          color: t.color,
          createdAt: now,
          updatedAt: now,
          deletedAt: null,
        } satisfies CloudTagDocument),
      ),
    );
    await Promise.all(
      words.map(async (w) => {
        const wordDoc: CloudWordDocument = {
          text: w.text,
          tagId: w.tagId,
          toneNote: w.toneNote,
          recording: null,
          createdAt: w.createdAt,
          updatedAt: w.updatedAt,
          deletedAt: null,
        };
        if (w.recordingUri) {
          const mimeType = w.audioMimeType ?? "audio/m4a";
          const uploadId = createId();
          const storagePath = recordingStoragePath(
            uid,
            w.id,
            uploadId,
            extensionForMimeType(mimeType),
          );
          try {
            await this.storage.ref(storagePath).putFile(w.recordingUri, { contentType: mimeType });
            wordDoc.recording = {
              storagePath,
              mimeType,
              durationMs: w.audioDurationMs ?? 0,
              uploadedAt: new Date().toISOString(),
            };
          } catch {
            await enqueueUpload(this.queueDb, uid, {
              id: `${uid}-${w.id}-${uploadId}`,
              wordId: w.id,
              uri: w.recordingUri,
              storagePath,
              mimeType,
              durationMs: w.audioDurationMs ?? 0,
              now,
            });
          }
        }
        await this.firestore.doc(`${userWordsPath(uid)}/${w.id}`).set(wordDoc);
      }),
    );
    await userDoc.set(
      { libraryInitialized: true, updatedAt: new Date().toISOString() },
      { merge: true },
    );
  }

  private async requireWord(id: string): Promise<MobileWordRecord> {
    const word = (await this.listWords()).find((w) => w.id === id);
    if (!word) throw new Error("词条不存在");
    return word;
  }
}
