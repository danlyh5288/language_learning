import { getAuth } from "@react-native-firebase/auth";
import {
  collection,
  doc,
  getDoc,
  getDocs,
  getFirestore,
  onSnapshot,
  query,
  setDoc,
  updateDoc,
  where,
} from "@react-native-firebase/firestore";
import { deleteObject, getStorage, putFile, ref } from "@react-native-firebase/storage";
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
import { createSerialRunner } from "../../../shared/serialRunner";
import type { TagRecord, WordInput, WordListFilters } from "../../../shared/types";
import {
  createId,
  errorCode,
  errorMessage,
  filterWords,
  normalizeTagId,
  normalizeWordText,
} from "../../../shared/vocabulary";
import {
  deleteQueuedUpload,
  enqueueUpload,
  getQueuedForWord,
  listQueued,
  markQueuedUploadError,
  replaceQueuedForWord,
} from "./cloudRecordingQueue";
import { FirebaseMobileSession, requireMobileUid } from "./firebaseMobileSession";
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

export { FirebaseMobileSession };

export class FirebaseVocabularyRepository implements VocabularyRepositoryApi {
  private readonly auth = getAuth();
  private readonly firestore = getFirestore();
  private readonly storage = getStorage();
  private readonly runRecordingQueue = createSerialRunner(() => this.drainRecordingQueue());
  constructor(private readonly queueDb: VocabDatabase) {}

  subscribe(listener: RepositoryChangeListener): RepositoryUnsubscribe {
    const uid = requireMobileUid(this.auth.currentUser);
    const sub = (path: string) => (onNext: () => void, onError: () => void) =>
      onSnapshot(this.activeDocs(path), onNext, onError);
    return createCoalescedSubscription([sub(userTagsPath(uid)), sub(userWordsPath(uid))], listener);
  }

  async loadVocabulary(): Promise<MobileVocabularyLibrary> {
    const uid = requireMobileUid(this.auth.currentUser);
    await this.processRecordingQueue().catch(() => undefined);
    const [tagSnap, wordSnap, queued] = await Promise.all([
      getDocs(this.activeDocs(userTagsPath(uid))),
      getDocs(this.activeDocs(userWordsPath(uid))),
      listQueued(this.queueDb, uid),
    ]);
    const queuedByWord = new Map(queued.map((upload) => [String(upload.word_id), upload]));
    return buildCloudVocabulary(tagSnap.docs, wordSnap.docs, (word, data) => {
      const queuedItem = queuedByWord.get(word.id);
      return {
        ...word,
        recordingUri: queuedItem ? String(queuedItem.local_uri) : null,
        audioMimeType: queuedItem
          ? String(queuedItem.mime_type)
          : (data.recording?.mimeType ?? null),
        hasRecording: word.hasRecording || Boolean(queuedItem),
        audioDurationMs: queuedItem ? Number(queuedItem.duration_ms) : word.audioDurationMs,
        recordingUploadStatus: queuedItem
          ? queuedItem.error
            ? "failed"
            : "queued"
          : word.recordingUploadStatus,
      };
    });
  }

  listWords = async (filters: WordListFilters = {}): Promise<MobileWordRecord[]> =>
    filterWords((await this.loadVocabulary()).words, filters);
  listTags = async (): Promise<TagRecord[]> => (await this.loadVocabulary()).tags;

  async createTag(name: string): Promise<TagRecord> {
    const uid = requireMobileUid(this.auth.currentUser);
    const normalized = name.trim();
    if (!normalized) throw new Error("标签名称不能为空");
    const tags = await this.listTags();
    const existing = tags.find((tag) => tag.name.toLowerCase() === normalized.toLowerCase());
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
    await setDoc(doc(this.firestore, `${userTagsPath(uid)}/${id}`), tagDoc);
    return cloudTagToRecord(id, tagDoc, 0, true);
  }

  async createWord(input: WordInput): Promise<MobileWordRecord> {
    const uid = requireMobileUid(this.auth.currentUser);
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
    await setDoc(doc(this.firestore, `${userWordsPath(uid)}/${id}`), wordDoc);
    return this.requireWord(id);
  }

  async updateWord(id: string, input: WordInput): Promise<MobileWordRecord> {
    const uid = requireMobileUid(this.auth.currentUser);
    await updateDoc(doc(this.firestore, `${userWordsPath(uid)}/${id}`), {
      text: normalizeWordText(input.text),
      tagId: normalizeTagId(input.tagId),
      toneNote: input.toneNote.trim(),
      updatedAt: new Date().toISOString(),
    });
    return this.requireWord(id);
  }

  async deleteWord(id: string): Promise<DeletedWordResult> {
    const uid = requireMobileUid(this.auth.currentUser);
    const queued = await getQueuedForWord(this.queueDb, uid, id);
    const now = new Date().toISOString();
    await updateDoc(doc(this.firestore, `${userWordsPath(uid)}/${id}`), {
      deletedAt: now,
      updatedAt: now,
    });
    return { recordingUri: queued ? String(queued.local_uri) : null };
  }

  async saveRecordingForWord(input: SavedRecordingInput): Promise<RecordingReplacementResult> {
    const uid = requireMobileUid(this.auth.currentUser);
    const id = `${uid}-${input.wordId}-${createId()}`;
    const old = await getQueuedForWord(this.queueDb, uid, input.wordId);
    await replaceQueuedForWord(this.queueDb, uid, {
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

  processRecordingQueue(): Promise<void> {
    return this.runRecordingQueue();
  }

  private async drainRecordingQueue(): Promise<void> {
    const uid = requireMobileUid(this.auth.currentUser);
    for (const upload of await listQueued(this.queueDb, uid)) {
      try {
        await putFile(ref(this.storage, String(upload.storage_path)), String(upload.local_uri), {
          contentType: String(upload.mime_type),
        });
        const storagePath = String(upload.storage_path);
        const wordRef = doc(this.firestore, `${userWordsPath(uid)}/${String(upload.word_id)}`);
        const replacedPath = await this.readRecordingPath(wordRef);
        const now = new Date().toISOString();
        await updateDoc(wordRef, {
          recording: {
            storagePath,
            mimeType: String(upload.mime_type),
            durationMs: Number(upload.duration_ms),
            uploadedAt: now,
          },
          updatedAt: now,
        });
        await deleteQueuedUpload(this.queueDb, uid, String(upload.id));
        if (replacedPath && replacedPath !== storagePath) {
          await this.deleteReplacedRecording(replacedPath);
        }
      } catch (caught) {
        await markQueuedUploadError(
          this.queueDb,
          uid,
          String(upload.id),
          errorMessage(caught),
          new Date().toISOString(),
        );
      }
    }
  }

  async importLocalLibrary(localRepository: VocabularyRepositoryApi): Promise<void> {
    const uid = requireMobileUid(this.auth.currentUser);
    const userDoc = doc(this.firestore, `users/${uid}`);
    if ((await getDoc(userDoc)).data()?.libraryInitialized) return;

    const [tags, words] = await Promise.all([
      localRepository.listTags(),
      localRepository.listWords(),
    ]);
    const now = new Date().toISOString();
    await Promise.all(
      tags.map((tag) =>
        setDoc(doc(this.firestore, `${userTagsPath(uid)}/${tag.id}`), {
          name: tag.name,
          color: tag.color,
          createdAt: now,
          updatedAt: now,
          deletedAt: null,
        } satisfies CloudTagDocument),
      ),
    );
    await Promise.all(
      words.map(async (word) => {
        const wordDoc: CloudWordDocument = {
          text: word.text,
          tagId: word.tagId,
          toneNote: word.toneNote,
          recording: null,
          createdAt: word.createdAt,
          updatedAt: word.updatedAt,
          deletedAt: null,
        };
        if (word.recordingUri) {
          const mimeType = word.audioMimeType ?? "audio/m4a";
          const uploadId = createId();
          const storagePath = recordingStoragePath(
            uid,
            word.id,
            uploadId,
            extensionForMimeType(mimeType),
          );
          try {
            await putFile(ref(this.storage, storagePath), word.recordingUri, {
              contentType: mimeType,
            });
            wordDoc.recording = {
              storagePath,
              mimeType,
              durationMs: word.audioDurationMs ?? 0,
              uploadedAt: new Date().toISOString(),
            };
          } catch {
            await enqueueUpload(this.queueDb, uid, {
              id: `${uid}-${word.id}-${uploadId}`,
              wordId: word.id,
              uri: word.recordingUri,
              storagePath,
              mimeType,
              durationMs: word.audioDurationMs ?? 0,
              now,
            });
          }
        }
        await setDoc(doc(this.firestore, `${userWordsPath(uid)}/${word.id}`), wordDoc);
      }),
    );
    await setDoc(
      userDoc,
      { libraryInitialized: true, updatedAt: new Date().toISOString() },
      { merge: true },
    );
  }

  private async readRecordingPath(wordRef: ReturnType<typeof doc>): Promise<string | null> {
    try {
      const data = (await getDoc(wordRef)).data() as CloudWordDocument | undefined;
      return data?.recording?.storagePath ?? null;
    } catch {
      return null;
    }
  }

  private async deleteReplacedRecording(storagePath: string): Promise<void> {
    try {
      await deleteObject(ref(this.storage, storagePath));
    } catch (caught) {
      if (errorCode(caught) === "storage/object-not-found") return;
      console.warn("Failed to delete replaced cloud recording", {
        storagePath,
        error: errorMessage(caught),
      });
    }
  }

  private activeDocs(path: string) {
    return query(collection(this.firestore, path), where("deletedAt", "==", null));
  }

  private async requireWord(id: string): Promise<MobileWordRecord> {
    const word = (await this.listWords()).find((item) => item.id === id);
    if (!word) throw new Error("词条不存在");
    return word;
  }
}
