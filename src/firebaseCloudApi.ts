import {
  createUserWithEmailAndPassword,
  sendEmailVerification,
  signInWithEmailAndPassword,
  signOut as firebaseSignOut,
} from "firebase/auth";
import {
  collection,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  query,
  setDoc,
  updateDoc,
  where,
} from "firebase/firestore";
import { getDownloadURL, ref } from "firebase/storage";
import {
  buildCloudVocabulary,
  cloudTagToRecord,
  cloudWordToRecord,
  createCoalescedSubscription,
  extensionForMimeType,
  recordingStoragePath,
  TAG_COLORS,
  userPath,
  userTagsPath,
  userWordsPath,
  type CloudLibraryDocument,
  type CloudTagDocument,
  type CloudWordDocument,
} from "../shared/firebaseSchema";
import type {
  AuthInput,
  AuthState,
  CloudSyncChangeListener,
  CloudSyncStatus,
  CloudSyncUnsubscribe,
  MonitorSnapshot,
  RecordingSaveInput,
  TagRecord,
  VocabApi,
  VocabularyLibrary,
  WordInput,
  WordListFilters,
  WordRecord,
} from "../shared/types";
import { createId, filterWords, normalizeTagId, normalizeWordText } from "../shared/vocabulary";
import {
  ensureAuthPersistence,
  getActiveAuthUser,
  getRuntime,
  isCloudModeEnabled,
  mapUser,
  requireUid,
  setCloudMode,
} from "./cloud/firebaseRuntime";
import { importLocalLibrary, processRecordingQueue } from "./cloud/librarySync";
import { getMonitorSnapshot, submitMonitorSnapshot } from "./cloud/monitorService";
import { countQueued, getQueuedForWord, listQueued, putQueued } from "./cloud/recordingUploadQueue";

const previewUrls = new Map<string, string>();

export function createFirebaseAwareApi(localApi: VocabApi): VocabApi {
  const cloud = new FirebaseCloudApi(localApi);
  const route = <T>(cloudFn: () => Promise<T>, localFn: () => Promise<T>) =>
    cloud.withCloudData(cloudFn, localFn);

  return {
    vocabulary: {
      load: () =>
        route(
          () => cloud.loadVocabulary(),
          () => localApi.vocabulary.load(),
        ),
    },
    words: {
      list: (filters?: WordListFilters) =>
        route(
          () => cloud.listWords(filters),
          () => localApi.words.list(filters),
        ),
      create: (input: WordInput) =>
        route(
          () => cloud.createWord(input),
          () => localApi.words.create(input),
        ),
      update: (id: string, input: WordInput) =>
        route(
          () => cloud.updateWord(id, input),
          () => localApi.words.update(id, input),
        ),
      delete: (id: string) =>
        route(
          () => cloud.deleteWord(id),
          () => localApi.words.delete(id),
        ),
    },
    tags: {
      list: () =>
        route(
          () => cloud.listTags(),
          () => localApi.tags.list(),
        ),
      create: (name: string) =>
        route(
          () => cloud.createTag(name),
          () => localApi.tags.create(name),
        ),
    },
    recordings: {
      saveForWord: (input: RecordingSaveInput) =>
        route(
          () => cloud.saveRecording(input),
          () => localApi.recordings.saveForWord(input),
        ),
      getPlaybackUrl: (id: string) =>
        route(
          () => cloud.getPlaybackUrl(id),
          () => localApi.recordings.getPlaybackUrl(id),
        ),
      readForWord: (id: string) => localApi.recordings.readForWord?.(id) ?? Promise.resolve(null),
    },
    auth: {
      getState: () => cloud.getAuthState(),
      signIn: (input: AuthInput) => cloud.authenticate("signIn", input),
      signUp: (input: AuthInput) => cloud.authenticate("signUp", input),
      sendVerificationEmail: () => cloud.sendVerificationEmail(),
      signOut: () => cloud.signOut(),
    },
    cloudSync: {
      getStatus: () => cloud.getStatus(),
      enable: () => cloud.enableCloudSync(),
      disable: () => cloud.disableCloudSync(),
      refresh: () => cloud.refresh(),
      subscribe: (listener: CloudSyncChangeListener) => cloud.subscribe(listener),
    },
    monitor: {
      getSnapshot: () => getMonitorSnapshot(),
      submitSnapshot: (snapshot: MonitorSnapshot) => submitMonitorSnapshot(snapshot),
    },
  };
}

class FirebaseCloudApi {
  constructor(private readonly localApi: VocabApi) {}

  async withCloudData<T>(cloudAction: () => Promise<T>, localAction: () => Promise<T>): Promise<T> {
    if (!isCloudModeEnabled()) return localAction();
    if (await getActiveAuthUser((await getRuntime()).auth)) return cloudAction();
    setCloudMode("local");
    return localAction();
  }

  getAuthState = async (): Promise<AuthState> => ({
    user: mapUser(await getActiveAuthUser((await getRuntime()).auth)),
  });

  async authenticate(mode: "signIn" | "signUp", input: AuthInput): Promise<AuthState> {
    const { auth } = await getRuntime();
    await ensureAuthPersistence(auth);
    const fn = mode === "signIn" ? signInWithEmailAndPassword : createUserWithEmailAndPassword;
    const { user } = await fn(auth, input.email.trim(), input.password);
    if (mode === "signUp") await sendEmailVerification(user).catch(() => undefined);
    setCloudMode("local");
    return { user: mapUser(user) };
  }

  async sendVerificationEmail(): Promise<AuthState> {
    const user = await getActiveAuthUser((await getRuntime()).auth);
    if (!user) throw new Error("请先登录后再发送验证邮件");
    await sendEmailVerification(user);
    return { user: mapUser(user) };
  }

  async signOut(): Promise<AuthState> {
    setCloudMode("local");
    await firebaseSignOut((await getRuntime()).auth);
    return { user: null };
  }

  async getStatus(): Promise<CloudSyncStatus> {
    const user = mapUser(await getActiveAuthUser((await getRuntime()).auth));
    const isEnabled = isCloudModeEnabled() && Boolean(user);
    if (isCloudModeEnabled() && !isEnabled) setCloudMode("local");
    return {
      mode: isEnabled ? "cloud" : "local",
      user,
      isEntitled: Boolean(user),
      isEnabled,
      isOnline: navigator.onLine,
      isSyncing: false,
      pendingRecordingUploads: user ? await countQueued(user.uid) : 0,
      lastSyncError: null,
    };
  }

  async enableCloudSync(): Promise<CloudSyncStatus> {
    const user = await getActiveAuthUser((await getRuntime()).auth);
    if (!user) throw new Error("请先登录后再开启云同步");
    const { db } = await getRuntime();
    const userDocRef = doc(db, userPath(user.uid));
    if (
      !((await getDoc(userDocRef)).data() as CloudLibraryDocument | undefined)?.libraryInitialized
    ) {
      await importLocalLibrary(this.localApi, user.uid);
      await setDoc(
        userDocRef,
        { libraryInitialized: true, updatedAt: new Date().toISOString() },
        { merge: true },
      );
    }
    setCloudMode("cloud");
    await processRecordingQueue(user.uid);
    return this.getStatus();
  }

  disableCloudSync = async (): Promise<CloudSyncStatus> => {
    setCloudMode("local");
    return this.getStatus();
  };

  async refresh(): Promise<CloudSyncStatus> {
    const user = await getActiveAuthUser((await getRuntime()).auth);
    if (user) {
      await user.reload();
      await processRecordingQueue(user.uid);
    }
    return this.getStatus();
  }

  async subscribe(listener: CloudSyncChangeListener): Promise<CloudSyncUnsubscribe> {
    const { db, auth } = await getRuntime();
    const user = await getActiveAuthUser(auth);
    if (!user || !isCloudModeEnabled()) return () => undefined;
    const sub = (path: string) => (next: () => void, err: () => void) =>
      onSnapshot(query(collection(db, path), where("deletedAt", "==", null)), next, err);
    return createCoalescedSubscription(
      [sub(userTagsPath(user.uid)), sub(userWordsPath(user.uid))],
      listener,
    );
  }

  async loadVocabulary(): Promise<VocabularyLibrary> {
    const { db, auth } = await getRuntime();
    const uid = requireUid(auth.currentUser);
    await processRecordingQueue(uid).catch(() => undefined);
    const [tagSnap, wordSnap, queued] = await Promise.all([
      getDocs(query(collection(db, userTagsPath(uid)), where("deletedAt", "==", null))),
      getDocs(query(collection(db, userWordsPath(uid)), where("deletedAt", "==", null))),
      listQueued(uid),
    ]);
    const queuedByWord = new Map(queued.map((item) => [item.wordId, item]));
    return buildCloudVocabulary(tagSnap.docs, wordSnap.docs, (word) =>
      decorateWithQueuedUpload(word, queuedByWord.get(word.id) ?? null),
    );
  }

  listTags = async (): Promise<TagRecord[]> => (await this.loadVocabulary()).tags;
  listWords = async (filters: WordListFilters = {}): Promise<WordRecord[]> =>
    filterWords((await this.loadVocabulary()).words, filters);

  async createTag(name: string): Promise<TagRecord> {
    const { db, auth } = await getRuntime();
    const uid = requireUid(auth.currentUser);
    const normalized = name.trim();
    if (!normalized) throw new Error("标签名称不能为空");
    const tagSnap = await getDocs(
      query(collection(db, userTagsPath(uid)), where("deletedAt", "==", null)),
    );
    const existingDoc = tagSnap.docs.find(
      (item) => (item.data() as CloudTagDocument).name.toLowerCase() === normalized.toLowerCase(),
    );
    if (existingDoc) {
      return cloudTagToRecord(
        existingDoc.id,
        existingDoc.data() as CloudTagDocument,
        0,
        existingDoc.metadata?.hasPendingWrites ?? false,
      );
    }

    const now = new Date().toISOString();
    const id = createId();
    const tagDoc: CloudTagDocument = {
      name: normalized,
      color: TAG_COLORS[tagSnap.docs.length % TAG_COLORS.length],
      createdAt: now,
      updatedAt: now,
      deletedAt: null,
    };
    await setDoc(doc(db, userTagsPath(uid), id), tagDoc);
    return cloudTagToRecord(id, tagDoc, 0, true);
  }

  async createWord(input: WordInput): Promise<WordRecord> {
    const { db, auth } = await getRuntime();
    const uid = requireUid(auth.currentUser);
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
    await setDoc(doc(db, userWordsPath(uid), id), wordDoc);
    const tag = await this.readTagRecord(uid, wordDoc.tagId);
    return cloudWordToRecord(id, wordDoc, tag, true);
  }

  async updateWord(id: string, input: WordInput): Promise<WordRecord> {
    const { db, auth } = await getRuntime();
    await updateDoc(doc(db, userWordsPath(requireUid(auth.currentUser)), id), {
      text: normalizeWordText(input.text),
      tagId: normalizeTagId(input.tagId),
      toneNote: input.toneNote.trim(),
      updatedAt: new Date().toISOString(),
    });
    return this.requireWord(id);
  }

  async deleteWord(id: string): Promise<void> {
    const { db, auth } = await getRuntime();
    const now = new Date().toISOString();
    await updateDoc(doc(db, userWordsPath(requireUid(auth.currentUser)), id), {
      deletedAt: now,
      updatedAt: now,
    });
  }

  async saveRecording(input: RecordingSaveInput): Promise<WordRecord> {
    const uid = requireUid((await getRuntime()).auth.currentUser);
    const uploadId = createId();
    const now = new Date().toISOString();
    await putQueued(uid, {
      id: `${uid}-${input.wordId}-${uploadId}`,
      wordId: input.wordId,
      blob: new Blob([input.audioBuffer], { type: input.mimeType }),
      mimeType: input.mimeType,
      durationMs: Math.max(0, Math.round(input.durationMs)),
      storagePath: recordingStoragePath(
        uid,
        input.wordId,
        uploadId,
        extensionForMimeType(input.mimeType),
      ),
      createdAt: now,
      updatedAt: now,
      error: null,
    });
    await processRecordingQueue(uid).catch(() => undefined);
    return this.requireWord(input.wordId);
  }

  async getPlaybackUrl(wordId: string): Promise<string | null> {
    const { db, auth, storage } = await getRuntime();
    const uid = requireUid(auth.currentUser);
    const queued = await getQueuedForWord(uid, wordId);
    if (queued) {
      const old = previewUrls.get(wordId);
      if (old) URL.revokeObjectURL(old);
      const url = URL.createObjectURL(queued.blob);
      previewUrls.set(wordId, url);
      return url;
    }
    const data = (await getDoc(doc(db, userWordsPath(uid), wordId))).data() as
      | CloudWordDocument
      | undefined;
    return data?.recording?.storagePath
      ? getDownloadURL(ref(storage, data.recording.storagePath))
      : null;
  }

  private async readTagRecord(uid: string, tagId: string | null): Promise<TagRecord | null> {
    if (!tagId) return null;
    const { db } = await getRuntime();
    const snap = await getDoc(doc(db, userTagsPath(uid), tagId));
    const data = snap.data() as CloudTagDocument | undefined;
    if (!data || data.deletedAt) return null;
    return cloudTagToRecord(snap.id, data, 0, snap.metadata?.hasPendingWrites ?? false);
  }

  private async requireWord(id: string): Promise<WordRecord> {
    const { db, auth } = await getRuntime();
    const uid = requireUid(auth.currentUser);
    const [wordSnap, queuedItem] = await Promise.all([
      getDoc(doc(db, userWordsPath(uid), id)),
      getQueuedForWord(uid, id),
    ]);
    const data = wordSnap.data() as CloudWordDocument | undefined;
    if (!data || data.deletedAt) throw new Error("词条不存在");
    const tag = await this.readTagRecord(uid, data.tagId);
    const word = cloudWordToRecord(
      wordSnap.id,
      data,
      tag,
      wordSnap.metadata?.hasPendingWrites ?? false,
    );
    return decorateWithQueuedUpload(word, queuedItem);
  }
}

function decorateWithQueuedUpload(
  word: WordRecord,
  queuedItem: { durationMs: number; error: string | null } | null,
): WordRecord {
  return queuedItem
    ? {
        ...word,
        hasRecording: true,
        audioDurationMs: queuedItem.durationMs,
        recordingUploadStatus: queuedItem.error ? "failed" : "queued",
      }
    : word;
}
