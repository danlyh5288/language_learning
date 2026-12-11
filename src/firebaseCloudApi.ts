import { initializeApp, type FirebaseApp } from "firebase/app";
import {
  browserLocalPersistence,
  createUserWithEmailAndPassword,
  getAuth,
  sendEmailVerification,
  setPersistence,
  signInWithEmailAndPassword,
  signOut as firebaseSignOut,
  type Auth,
  type User,
} from "firebase/auth";
import {
  collection,
  doc,
  getDoc,
  getDocs,
  initializeFirestore,
  limit,
  onSnapshot,
  persistentLocalCache,
  persistentSingleTabManager,
  query,
  setDoc,
  updateDoc,
  where,
  type Firestore,
} from "firebase/firestore";
import {
  getDownloadURL,
  getStorage,
  ref,
  uploadBytes,
  type FirebaseStorage,
} from "firebase/storage";
import {
  cloudTagToRecord,
  cloudWordToRecord,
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
import {
  type AuthInput,
  type AuthState,
  type CloudSyncChangeListener,
  type CloudSyncStatus,
  type CloudSyncUnsubscribe,
  type CloudUser,
  type HealthCheckResult,
  type HealthService,
  type HealthStatus,
  type MonitorSnapshot,
  type MonitorSubmitResult,
  type RecordingSaveInput,
  type TagRecord,
  type VocabApi,
  type VocabularyLibrary,
  type WordInput,
  type WordListFilters,
  type WordRecord,
} from "../shared/types";
import { getFirebaseWebConfig } from "./firebaseConfig";
import { filterWords } from "../shared/vocabulary";

const CLOUD_MODE_KEY = "pronunciation-vault-cloud-mode";
const QUEUE_DB_NAME = "pronunciation-vault-cloud-recordings";
const QUEUE_STORE_NAME = "recordingUploads";
const MAX_AUTH_SESSION_AGE_MS = 30 * 24 * 60 * 60 * 1000;

type QueuedRecordingUpload = {
  id: string;
  wordId: string;
  blob: Blob;
  mimeType: string;
  durationMs: number;
  storagePath: string;
  createdAt: string;
  updatedAt: string;
  error: string | null;
};

type FirebaseRuntime = {
  app: FirebaseApp;
  auth: Auth;
  db: Firestore;
  storage: FirebaseStorage;
  functionsBaseUrl: string;
};

type HealthCheckOutcome = {
  status: HealthStatus;
  message: string;
  errorCode?: string | null;
};

let runtimePromise: Promise<FirebaseRuntime> | null = null;
let authPersistencePromise: Promise<void> | null = null;
const previewUrls = new Map<string, string>();

export function createFirebaseAwareApi(localApi: VocabApi): VocabApi {
  const cloud = new FirebaseCloudApi(localApi);

  return {
    vocabulary: {
      load: () =>
        cloud.withCloudData(
          () => cloud.loadVocabulary(),
          () => localApi.vocabulary.load(),
        ),
    },
    words: {
      list: (filters?: WordListFilters) =>
        cloud.withCloudData(
          () => cloud.listWords(filters),
          () => localApi.words.list(filters),
        ),
      create: (input: WordInput) =>
        cloud.withCloudData(
          () => cloud.createWord(input),
          () => localApi.words.create(input),
        ),
      update: (id: string, input: WordInput) =>
        cloud.withCloudData(
          () => cloud.updateWord(id, input),
          () => localApi.words.update(id, input),
        ),
      delete: (id: string) =>
        cloud.withCloudData(
          () => cloud.deleteWord(id),
          () => localApi.words.delete(id),
        ),
    },
    tags: {
      list: () =>
        cloud.withCloudData(
          () => cloud.listTags(),
          () => localApi.tags.list(),
        ),
      create: (name: string) =>
        cloud.withCloudData(
          () => cloud.createTag(name),
          () => localApi.tags.create(name),
        ),
    },
    recordings: {
      saveForWord: (input: RecordingSaveInput) =>
        cloud.withCloudData(
          () => cloud.saveRecording(input),
          () => localApi.recordings.saveForWord(input),
        ),
      getPlaybackUrl: (wordId: string) =>
        cloud.withCloudData(
          () => cloud.getPlaybackUrl(wordId),
          () => localApi.recordings.getPlaybackUrl(wordId),
        ),
      readForWord: (wordId: string) =>
        localApi.recordings.readForWord?.(wordId) ?? Promise.resolve(null),
    },
    auth: {
      getState: () => cloud.getAuthState(),
      signIn: (input: AuthInput) => cloud.signIn(input),
      signUp: (input: AuthInput) => cloud.signUp(input),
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
      getSnapshot: () => cloud.getMonitorSnapshot(),
      submitSnapshot: (snapshot: MonitorSnapshot) => cloud.submitMonitorSnapshot(snapshot),
    },
  };
}

class FirebaseCloudApi {
  constructor(private readonly localApi: VocabApi) {}

  isCloudEnabled(): boolean {
    return localStorage.getItem(CLOUD_MODE_KEY) === "cloud";
  }

  async withCloudData<T>(cloudAction: () => Promise<T>, localAction: () => Promise<T>): Promise<T> {
    if (!(await this.canUseCloudData())) {
      return localAction();
    }
    return cloudAction();
  }

  async getAuthState(): Promise<AuthState> {
    const { auth } = await getRuntime();
    return { user: mapUser(await getActiveAuthUser(auth)) };
  }

  async signIn(input: AuthInput): Promise<AuthState> {
    const { auth } = await getRuntime();
    await ensureAuthPersistence(auth);
    const credential = await signInWithEmailAndPassword(auth, input.email.trim(), input.password);
    localStorage.setItem(CLOUD_MODE_KEY, "local");
    return { user: mapUser(credential.user) };
  }

  async signUp(input: AuthInput): Promise<AuthState> {
    const { auth } = await getRuntime();
    await ensureAuthPersistence(auth);
    const credential = await createUserWithEmailAndPassword(
      auth,
      input.email.trim(),
      input.password,
    );
    await sendEmailVerification(credential.user).catch(() => undefined);
    localStorage.setItem(CLOUD_MODE_KEY, "local");
    return { user: mapUser(credential.user) };
  }

  async sendVerificationEmail(): Promise<AuthState> {
    const { auth } = await getRuntime();
    const user = await getActiveAuthUser(auth);
    if (!user) {
      throw new Error("请先登录后再发送验证邮件");
    }
    await sendEmailVerification(user);
    return { user: mapUser(user) };
  }

  async signOut(): Promise<AuthState> {
    const { auth } = await getRuntime();
    localStorage.setItem(CLOUD_MODE_KEY, "local");
    await firebaseSignOut(auth);
    return { user: null };
  }

  async getStatus(): Promise<CloudSyncStatus> {
    const { auth } = await getRuntime();
    const user = mapUser(await getActiveAuthUser(auth));
    const canUseCloud = this.isCloudEnabled() && Boolean(user);
    if (this.isCloudEnabled() && !canUseCloud) {
      localStorage.setItem(CLOUD_MODE_KEY, "local");
    }
    return {
      mode: canUseCloud ? "cloud" : "local",
      user,
      isEntitled: Boolean(user),
      isEnabled: canUseCloud,
      isOnline: navigator.onLine,
      isSyncing: false,
      pendingRecordingUploads: user ? await countQueuedRecordings(user.uid) : 0,
      lastSyncError: null,
    };
  }

  async enableCloudSync(): Promise<CloudSyncStatus> {
    const { auth } = await getRuntime();
    const user = await getActiveAuthUser(auth);
    if (!user) {
      throw new Error("请先登录后再开启云同步");
    }
    await this.activateCloudSync(user.uid);
    return this.getStatus();
  }

  async disableCloudSync(): Promise<CloudSyncStatus> {
    localStorage.setItem(CLOUD_MODE_KEY, "local");
    return this.getStatus();
  }

  async refresh(): Promise<CloudSyncStatus> {
    const { auth } = await getRuntime();
    const user = await getActiveAuthUser(auth);
    if (user) {
      await user.reload();
      await this.processRecordingQueue(user.uid);
    }
    return this.getStatus();
  }

  async getMonitorSnapshot(): Promise<MonitorSnapshot> {
    const checkedAt = new Date().toISOString();
    let uid: string | null = null;
    let mode = this.isCloudEnabled() ? ("cloud" as const) : ("local" as const);
    let pendingRecordingUploads = 0;
    let failedRecordingUploads = 0;

    const authCheck = await timedHealthCheck("auth", async () => {
      const { auth } = await getRuntime();
      const user = await getActiveAuthUser(auth);
      uid = user?.uid ?? null;
      if (!user) {
        return {
          status: this.isCloudEnabled() ? "down" : "unknown",
          message: this.isCloudEnabled()
            ? "cloud mode is enabled but no active auth user was found"
            : "no cloud user is signed in",
        };
      }
      await user.getIdToken(false);
      return { status: "ok", message: "active Firebase auth session" };
    });

    if (uid) {
      const queued = await listQueuedRecordings(uid).catch(() => []);
      pendingRecordingUploads = queued.length;
      failedRecordingUploads = queued.filter((upload) => Boolean(upload.error)).length;
    }

    if (!uid && mode === "cloud") {
      mode = "local";
    }

    const checks = [
      authCheck,
      await this.checkFirestore(uid),
      await this.checkStorage(uid, pendingRecordingUploads, failedRecordingUploads),
      await this.checkFunctions(),
      recordingQueueHealthCheck(pendingRecordingUploads, failedRecordingUploads),
    ];

    return {
      schemaVersion: 1,
      appVersion: import.meta.env.VITE_APP_VERSION?.trim() || "dev",
      platform: window.vocabApi ? "electron" : "web",
      checkedAt,
      mode,
      uidHash: uid ? await hashUid(uid) : null,
      isOnline: navigator.onLine,
      pendingRecordingUploads,
      failedRecordingUploads,
      checks,
    };
  }

  async submitMonitorSnapshot(snapshot: MonitorSnapshot): Promise<MonitorSubmitResult> {
    const { auth, functionsBaseUrl } = await getRuntime();
    const user = await getActiveAuthUser(auth);
    if (!user) {
      throw new Error("请先登录后再上报诊断");
    }

    const response = await fetchWithTimeout(`${functionsBaseUrl}/monitorIngest`, {
      method: "POST",
      headers: {
        authorization: `Bearer ${await user.getIdToken(false)}`,
        "content-type": "application/json",
      },
      body: JSON.stringify(snapshot),
    });
    if (!response.ok) {
      throw new Error(`诊断上报失败：HTTP ${response.status}`);
    }
    return response.json().catch(() => ({ accepted: true })) as Promise<MonitorSubmitResult>;
  }

  private async checkFirestore(uid: string | null): Promise<HealthCheckResult> {
    return timedHealthCheck("firestore", async () => {
      if (!uid) {
        return { status: "unknown", message: "Firestore check needs a signed-in user" };
      }
      const { db } = await getRuntime();
      await Promise.all([
        getDocs(query(collection(db, userTagsPath(uid)), where("deletedAt", "==", null), limit(1))),
        getDocs(
          query(collection(db, userWordsPath(uid)), where("deletedAt", "==", null), limit(1)),
        ),
      ]);
      return { status: "ok", message: "user vocabulary collections are readable" };
    });
  }

  private async checkStorage(
    uid: string | null,
    pendingRecordingUploads: number,
    failedRecordingUploads: number,
  ): Promise<HealthCheckResult> {
    return timedHealthCheck("storage", async () => {
      if (!uid) {
        return { status: "unknown", message: "Storage check needs a signed-in user" };
      }
      await getRuntime();
      if (!navigator.onLine) {
        return {
          status: "degraded",
          message: "browser reports offline; recording uploads will stay queued",
        };
      }
      if (failedRecordingUploads > 0) {
        return {
          status: "degraded",
          message: `${failedRecordingUploads} recording upload${failedRecordingUploads === 1 ? "" : "s"} previously failed`,
        };
      }
      if (pendingRecordingUploads > 0) {
        return {
          status: "degraded",
          message: `${pendingRecordingUploads} recording upload${pendingRecordingUploads === 1 ? "" : "s"} waiting in the local queue`,
        };
      }
      return { status: "ok", message: "Storage SDK is initialized; no queued recording uploads" };
    });
  }

  private async checkFunctions(): Promise<HealthCheckResult> {
    return timedHealthCheck("functions", async () => {
      const { functionsBaseUrl } = await getRuntime();
      const response = await fetchWithTimeout(`${functionsBaseUrl}/monitorHealth`);
      if (!response.ok) {
        return {
          status: response.status >= 500 ? "down" : "degraded",
          message: `monitorHealth returned HTTP ${response.status}`,
          errorCode: `http-${response.status}`,
        };
      }
      return { status: "ok", message: "monitorHealth responded" };
    });
  }

  private async canUseCloudData(): Promise<boolean> {
    if (!this.isCloudEnabled()) {
      return false;
    }
    const { auth } = await getRuntime();
    const user = await getActiveAuthUser(auth);
    if (user) {
      return true;
    }
    localStorage.setItem(CLOUD_MODE_KEY, "local");
    return false;
  }

  async subscribe(listener: CloudSyncChangeListener): Promise<CloudSyncUnsubscribe> {
    const { db, auth } = await getRuntime();
    const user = await getActiveAuthUser(auth);
    if (!user || !this.isCloudEnabled()) {
      return () => undefined;
    }

    const initialized = { tags: false, words: false };
    let notifyTimer: ReturnType<typeof setTimeout> | null = null;
    const notify = () => {
      if (notifyTimer) {
        return;
      }
      notifyTimer = setTimeout(() => {
        notifyTimer = null;
        listener();
      }, 0);
    };
    const notifyAfterInitial = (key: keyof typeof initialized) => () => {
      if (!initialized[key]) {
        initialized[key] = true;
        return;
      }
      notify();
    };
    const unsubscribers = [
      onSnapshot(
        query(collection(db, userTagsPath(user.uid)), where("deletedAt", "==", null)),
        notifyAfterInitial("tags"),
        notify,
      ),
      onSnapshot(
        query(collection(db, userWordsPath(user.uid)), where("deletedAt", "==", null)),
        notifyAfterInitial("words"),
        notify,
      ),
    ];

    return () => {
      if (notifyTimer) {
        clearTimeout(notifyTimer);
      }
      unsubscribers.forEach((unsubscribe) => unsubscribe());
    };
  }

  async loadVocabulary(): Promise<VocabularyLibrary> {
    const { db, auth } = await getRuntime();
    const uid = requireUid(auth.currentUser);
    await this.processRecordingQueue(uid).catch(() => undefined);

    const [tagSnapshot, wordSnapshot, queuedRecordings] = await Promise.all([
      getDocs(query(collection(db, userTagsPath(uid)), where("deletedAt", "==", null))),
      getDocs(query(collection(db, userWordsPath(uid)), where("deletedAt", "==", null))),
      listQueuedRecordings(uid),
    ]);
    const tagsById = new Map<string, TagRecord>();
    tagSnapshot.docs.forEach((item) => {
      tagsById.set(
        item.id,
        cloudTagToRecord(
          item.id,
          item.data() as CloudTagDocument,
          0,
          item.metadata.hasPendingWrites,
        ),
      );
    });
    const queuedByWordId = new Map(queuedRecordings.map((item) => [item.wordId, item]));

    const words = wordSnapshot.docs
      .map((item) => {
        const data = item.data() as CloudWordDocument;
        const word = cloudWordToRecord(
          item.id,
          data,
          tagsById.get(data.tagId ?? "") ?? null,
          item.metadata.hasPendingWrites,
        );
        const queued = queuedByWordId.get(word.id);
        return queued
          ? {
              ...word,
              hasRecording: true,
              audioDurationMs: queued.durationMs,
              recordingUploadStatus: queued.error ? ("failed" as const) : ("queued" as const),
            }
          : word;
      })
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
    const wordCounts = new Map<string, number>();
    words.forEach((word) => {
      if (word.tagId) {
        wordCounts.set(word.tagId, (wordCounts.get(word.tagId) ?? 0) + 1);
      }
    });
    const tags = Array.from(tagsById.values())
      .map((tag) => ({ ...tag, wordCount: wordCounts.get(tag.id) ?? 0 }))
      .sort((a, b) => a.name.localeCompare(b.name));

    return { words, tags };
  }

  async listTags(): Promise<TagRecord[]> {
    return (await this.loadVocabulary()).tags;
  }

  async createTag(name: string): Promise<TagRecord> {
    const { db, auth } = await getRuntime();
    const uid = requireUid(auth.currentUser);
    const normalizedName = name.trim();
    if (!normalizedName) {
      throw new Error("标签名称不能为空");
    }

    const tags = await this.listTags();
    const existing = tags.find((tag) => tag.name.toLowerCase() === normalizedName.toLowerCase());
    if (existing) {
      return existing;
    }

    const now = new Date().toISOString();
    const id = createId();
    const tagDoc: CloudTagDocument = {
      name: normalizedName,
      color: TAG_COLORS[tags.length % TAG_COLORS.length],
      createdAt: now,
      updatedAt: now,
      deletedAt: null,
    };
    await setDoc(doc(db, userTagsPath(uid), id), tagDoc);
    return cloudTagToRecord(id, tagDoc, 0, true);
  }

  async listWords(filters: WordListFilters = {}): Promise<WordRecord[]> {
    return filterWords((await this.loadVocabulary()).words, filters);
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
    return this.requireWord(id);
  }

  async updateWord(id: string, input: WordInput): Promise<WordRecord> {
    const { db, auth } = await getRuntime();
    const uid = requireUid(auth.currentUser);
    const now = new Date().toISOString();
    await updateDoc(doc(db, userWordsPath(uid), id), {
      text: normalizeWordText(input.text),
      tagId: normalizeTagId(input.tagId),
      toneNote: input.toneNote.trim(),
      updatedAt: now,
    });
    return this.requireWord(id);
  }

  async deleteWord(id: string): Promise<void> {
    const { db, auth } = await getRuntime();
    const uid = requireUid(auth.currentUser);
    const now = new Date().toISOString();
    await updateDoc(doc(db, userWordsPath(uid), id), { deletedAt: now, updatedAt: now });
  }

  async saveRecording(input: RecordingSaveInput): Promise<WordRecord> {
    const { auth } = await getRuntime();
    const uid = requireUid(auth.currentUser);
    const blob = new Blob([input.audioBuffer], { type: input.mimeType });
    const extension = extensionForMimeType(input.mimeType);
    const uploadId = createId();
    const storagePath = recordingStoragePath(uid, input.wordId, uploadId, extension);
    const upload: QueuedRecordingUpload = {
      id: `${uid}-${input.wordId}-${uploadId}`,
      wordId: input.wordId,
      blob,
      mimeType: input.mimeType,
      durationMs: Math.max(0, Math.round(input.durationMs)),
      storagePath,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      error: null,
    };

    await putQueuedRecording(uid, upload);
    await this.processRecordingQueue(uid).catch(() => undefined);
    return this.requireWord(input.wordId);
  }

  async getPlaybackUrl(wordId: string): Promise<string | null> {
    const { db, auth, storage } = await getRuntime();
    const uid = requireUid(auth.currentUser);
    const queued = await getQueuedRecordingForWord(uid, wordId);
    if (queued) {
      const old = previewUrls.get(wordId);
      if (old) {
        URL.revokeObjectURL(old);
      }
      const url = URL.createObjectURL(queued.blob);
      previewUrls.set(wordId, url);
      return url;
    }

    const wordSnapshot = await getDoc(doc(db, userWordsPath(uid), wordId));
    const data = wordSnapshot.data() as CloudWordDocument | undefined;
    if (!data?.recording?.storagePath) {
      return null;
    }
    return getDownloadURL(ref(storage, data.recording.storagePath));
  }

  private async activateCloudSync(uid: string): Promise<void> {
    const { db } = await getRuntime();
    const userDocRef = doc(db, userPath(uid));
    const userDoc = await getDoc(userDocRef);
    const data = userDoc.data() as CloudLibraryDocument | undefined;
    if (!data?.libraryInitialized) {
      await this.importLocalLibrary(uid);
      await setDoc(
        userDocRef,
        { libraryInitialized: true, updatedAt: new Date().toISOString() },
        { merge: true },
      );
    }
    localStorage.setItem(CLOUD_MODE_KEY, "cloud");
    await this.processRecordingQueue(uid);
  }

  private async importLocalLibrary(uid: string): Promise<void> {
    const { db, storage } = await getRuntime();
    const [tags, words] = await Promise.all([
      this.localApi.tags.list(),
      this.localApi.words.list(),
    ]);
    const now = new Date().toISOString();
    await Promise.all(
      tags.map((tag) =>
        setDoc(doc(db, userTagsPath(uid), tag.id), {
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
        if (word.hasRecording) {
          const recording = await this.readLocalRecording(word.id);
          if (recording) {
            const uploadId = createId();
            const storagePath = recordingStoragePath(
              uid,
              word.id,
              uploadId,
              extensionForMimeType(recording.mimeType),
            );
            try {
              await uploadBytes(ref(storage, storagePath), recording.blob, {
                contentType: recording.mimeType,
              });
              wordDoc.recording = {
                storagePath,
                mimeType: recording.mimeType,
                durationMs: word.audioDurationMs ?? 0,
                uploadedAt: new Date().toISOString(),
              };
            } catch {
              await putQueuedRecording(uid, {
                id: `${uid}-${word.id}-${uploadId}`,
                wordId: word.id,
                blob: recording.blob,
                mimeType: recording.mimeType,
                durationMs: word.audioDurationMs ?? 0,
                storagePath,
                createdAt: now,
                updatedAt: now,
                error: null,
              });
            }
          }
        }
        await setDoc(doc(db, userWordsPath(uid), word.id), wordDoc);
      }),
    );
  }

  private async readLocalRecording(
    wordId: string,
  ): Promise<{ blob: Blob; mimeType: string } | null> {
    const directRead = this.localApi.recordings.readForWord;
    if (directRead) {
      try {
        const data = await directRead(wordId);
        if (!data) {
          return null;
        }
        const mimeType = data.mimeType || "audio/webm";
        return {
          blob: new Blob([data.audioBuffer], { type: mimeType }),
          mimeType,
        };
      } catch (caught) {
        console.warn("Failed to read local recording for cloud import", {
          wordId,
          error: errorMessage(caught),
        });
        return null;
      }
    }

    const playbackUrl = await this.localApi.recordings.getPlaybackUrl(wordId);
    if (!playbackUrl) {
      return null;
    }

    try {
      const response = await fetch(playbackUrl);
      if (!response.ok) {
        return null;
      }
      const blob = await response.blob();
      return {
        blob,
        mimeType: blob.type || "audio/webm",
      };
    } catch (caught) {
      console.warn("Failed to fetch local recording for cloud import", {
        wordId,
        error: errorMessage(caught),
      });
      return null;
    }
  }

  private async requireWord(id: string): Promise<WordRecord> {
    const words = await this.listWords();
    const word = words.find((item) => item.id === id);
    if (!word) {
      throw new Error("词条不存在");
    }
    return word;
  }

  private async processRecordingQueue(uid: string): Promise<void> {
    if (!navigator.onLine) {
      return;
    }
    const { db, storage } = await getRuntime();
    const queued = await listQueuedRecordings(uid);
    for (const upload of queued) {
      try {
        await uploadBytes(ref(storage, upload.storagePath), upload.blob, {
          contentType: upload.mimeType,
        });
        await updateDoc(doc(db, userWordsPath(uid), upload.wordId), {
          recording: {
            storagePath: upload.storagePath,
            mimeType: upload.mimeType,
            durationMs: upload.durationMs,
            uploadedAt: new Date().toISOString(),
          },
          updatedAt: new Date().toISOString(),
        });
        await deleteQueuedRecording(uid, upload.id);
      } catch (caught) {
        await putQueuedRecording(uid, {
          ...upload,
          error: errorMessage(caught),
          updatedAt: new Date().toISOString(),
        });
      }
    }
  }
}

async function getRuntime(): Promise<FirebaseRuntime> {
  if (!runtimePromise) {
    runtimePromise = Promise.resolve().then(() => {
      const config = getFirebaseWebConfig();
      const app = initializeApp(config);
      return {
        app,
        auth: getAuth(app),
        db: initializeFirestore(app, {
          localCache: persistentLocalCache({ tabManager: persistentSingleTabManager(undefined) }),
        }),
        storage: getStorage(app),
        functionsBaseUrl: functionsBaseUrl(config.projectId),
      };
    });
  }
  return runtimePromise;
}

function functionsBaseUrl(projectId: string): string {
  const configured = import.meta.env.VITE_FIREBASE_FUNCTIONS_BASE_URL?.trim();
  if (configured) {
    return configured.replace(/\/+$/, "");
  }
  return `https://us-central1-${projectId}.cloudfunctions.net`;
}

function ensureAuthPersistence(auth: Auth): Promise<void> {
  authPersistencePromise ??= setPersistence(auth, browserLocalPersistence);
  return authPersistencePromise;
}

async function getActiveAuthUser(auth: Auth): Promise<User | null> {
  await ensureAuthPersistence(auth);
  const user = auth.currentUser;
  if (!user) {
    return null;
  }
  if (!isAuthSessionExpired(user)) {
    return user;
  }

  localStorage.setItem(CLOUD_MODE_KEY, "local");
  await firebaseSignOut(auth);
  return null;
}

function isAuthSessionExpired(user: User): boolean {
  const lastSignInTime = user.metadata?.lastSignInTime;
  if (!lastSignInTime) {
    return false;
  }

  const lastSignInMs = Date.parse(lastSignInTime);
  return Number.isFinite(lastSignInMs) && Date.now() - lastSignInMs > MAX_AUTH_SESSION_AGE_MS;
}

function mapUser(user: User | null): CloudUser | null {
  return user ? { uid: user.uid, email: user.email, emailVerified: user.emailVerified } : null;
}

function requireUid(user: User | null): string {
  if (!user) {
    throw new Error("请先登录后再使用云同步");
  }
  return user.uid;
}

function normalizeWordText(text: string): string {
  const trimmed = text.trim();
  if (!trimmed) {
    throw new Error("词条不能为空");
  }
  return trimmed;
}

function normalizeTagId(tagId: string | null): string | null {
  return tagId && tagId.trim() ? tagId : null;
}

function createId(): string {
  return crypto.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

function errorMessage(caught: unknown): string {
  return caught instanceof Error ? caught.message : "操作失败";
}

function errorCode(caught: unknown): string | null {
  if (typeof caught === "object" && caught !== null && "code" in caught) {
    const code = (caught as { code?: unknown }).code;
    return typeof code === "string" ? code : null;
  }
  return null;
}

async function timedHealthCheck(
  service: HealthService,
  check: () => Promise<HealthCheckOutcome>,
): Promise<HealthCheckResult> {
  const startedAt = performance.now();
  const checkedAt = new Date().toISOString();
  try {
    const result = await check();
    return {
      service,
      status: result.status,
      latencyMs: Math.max(0, Math.round(performance.now() - startedAt)),
      checkedAt,
      message: result.message,
      errorCode: result.errorCode ?? null,
    };
  } catch (caught) {
    return {
      service,
      status: "down",
      latencyMs: Math.max(0, Math.round(performance.now() - startedAt)),
      checkedAt,
      message: errorMessage(caught),
      errorCode: errorCode(caught),
    };
  }
}

function recordingQueueHealthCheck(
  pendingRecordingUploads: number,
  failedRecordingUploads: number,
): HealthCheckResult {
  const checkedAt = new Date().toISOString();
  if (failedRecordingUploads > 0) {
    return {
      service: "recordingQueue",
      status: "degraded",
      latencyMs: null,
      checkedAt,
      message: `${failedRecordingUploads} recording upload${failedRecordingUploads === 1 ? "" : "s"} failed`,
      errorCode: "recording-queue-failed",
    };
  }
  if (pendingRecordingUploads > 0) {
    return {
      service: "recordingQueue",
      status: "degraded",
      latencyMs: null,
      checkedAt,
      message: `${pendingRecordingUploads} recording upload${pendingRecordingUploads === 1 ? "" : "s"} pending`,
      errorCode: "recording-queue-pending",
    };
  }
  return {
    service: "recordingQueue",
    status: "ok",
    latencyMs: null,
    checkedAt,
    message: "recording upload queue is empty",
    errorCode: null,
  };
}

async function fetchWithTimeout(
  url: string,
  init: RequestInit = {},
  timeoutMs = 8000,
): Promise<Response> {
  const controller = new AbortController();
  const timeout = window.setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    window.clearTimeout(timeout);
  }
}

async function hashUid(uid: string): Promise<string> {
  const subtle = crypto.subtle;
  if (subtle) {
    const digest = await subtle.digest("SHA-256", new TextEncoder().encode(uid));
    return Array.from(new Uint8Array(digest))
      .map((byte) => byte.toString(16).padStart(2, "0"))
      .join("")
      .slice(0, 32);
  }
  let hash = 2166136261;
  for (let index = 0; index < uid.length; index += 1) {
    hash ^= uid.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return `fnv-${(hash >>> 0).toString(16).padStart(8, "0")}`;
}

async function openQueueDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(QUEUE_DB_NAME, 1);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(QUEUE_STORE_NAME)) {
        const store = db.createObjectStore(QUEUE_STORE_NAME, { keyPath: "id" });
        store.createIndex("uid", "uid", { unique: false });
        store.createIndex("uid_wordId", ["uid", "wordId"], { unique: false });
      }
    };
    request.onerror = () => reject(request.error);
    request.onsuccess = () => resolve(request.result);
  });
}

async function putQueuedRecording(uid: string, upload: QueuedRecordingUpload): Promise<void> {
  if (!hasIndexedDb()) {
    return;
  }
  const db = await openQueueDb();
  await idbRequest(
    db
      .transaction(QUEUE_STORE_NAME, "readwrite")
      .objectStore(QUEUE_STORE_NAME)
      .put({ ...upload, uid }),
  );
  db.close();
}

async function listQueuedRecordings(uid: string): Promise<QueuedRecordingUpload[]> {
  if (!hasIndexedDb()) {
    return [];
  }
  const db = await openQueueDb();
  const tx = db.transaction(QUEUE_STORE_NAME, "readonly");
  const result = await idbRequest<({ uid: string } & QueuedRecordingUpload)[]>(
    tx.objectStore(QUEUE_STORE_NAME).index("uid").getAll(uid) as IDBRequest<
      ({ uid: string } & QueuedRecordingUpload)[]
    >,
  );
  db.close();
  return result;
}

async function countQueuedRecordings(uid: string): Promise<number> {
  if (!hasIndexedDb()) {
    return 0;
  }
  const db = await openQueueDb();
  const count = await idbRequest<number>(
    db
      .transaction(QUEUE_STORE_NAME, "readonly")
      .objectStore(QUEUE_STORE_NAME)
      .index("uid")
      .count(uid),
  );
  db.close();
  return count;
}

async function getQueuedRecordingForWord(
  uid: string,
  wordId: string,
): Promise<QueuedRecordingUpload | null> {
  if (!hasIndexedDb()) {
    return null;
  }
  const db = await openQueueDb();
  const results = await idbRequest<({ uid: string } & QueuedRecordingUpload)[]>(
    db
      .transaction(QUEUE_STORE_NAME, "readonly")
      .objectStore(QUEUE_STORE_NAME)
      .index("uid_wordId")
      .getAll([uid, wordId]),
  );
  db.close();
  return results[0] ?? null;
}

async function deleteQueuedRecording(uid: string, id: string): Promise<void> {
  if (!hasIndexedDb()) {
    return;
  }
  const db = await openQueueDb();
  const existing = await idbRequest<({ uid: string } & QueuedRecordingUpload) | undefined>(
    db.transaction(QUEUE_STORE_NAME, "readonly").objectStore(QUEUE_STORE_NAME).get(id),
  );
  if (existing?.uid !== uid) {
    db.close();
    return;
  }
  await idbRequest(
    db.transaction(QUEUE_STORE_NAME, "readwrite").objectStore(QUEUE_STORE_NAME).delete(id),
  );
  db.close();
}

function hasIndexedDb(): boolean {
  return typeof indexedDB !== "undefined";
}

function idbRequest<T = unknown>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onerror = () => reject(request.error);
    request.onsuccess = () => resolve(request.result);
  });
}
