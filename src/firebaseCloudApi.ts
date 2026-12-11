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
  buildCloudVocabulary,
  cloudTagToRecord,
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
  CloudUser,
  HealthCheckResult,
  HealthService,
  HealthStatus,
  MonitorSnapshot,
  MonitorSubmitResult,
  RecordingSaveInput,
  TagRecord,
  VocabApi,
  VocabularyLibrary,
  WordInput,
  WordListFilters,
  WordRecord,
} from "../shared/types";
import {
  createId,
  errorCode,
  errorMessage,
  filterWords,
  normalizeTagId,
  normalizeWordText,
} from "../shared/vocabulary";
import { getFirebaseWebConfig } from "./firebaseConfig";

const CLOUD_MODE_KEY = "pronunciation-vault-cloud-mode";
const QUEUE_DB_NAME = "pronunciation-vault-cloud-recordings";
const QUEUE_STORE = "recordingUploads";
const MAX_AUTH_AGE_MS = 30 * 24 * 60 * 60 * 1000;

type QueuedUpload = {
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
type StoredUpload = QueuedUpload & { uid: string };
type Runtime = {
  app: FirebaseApp;
  auth: Auth;
  db: Firestore;
  storage: FirebaseStorage;
  functionsBaseUrl: string;
};

let runtimePromise: Promise<Runtime> | null = null;
let authPersistencePromise: Promise<void> | null = null;
const previewUrls = new Map<string, string>();

export function createFirebaseAwareApi(localApi: VocabApi): VocabApi {
  const c = new FirebaseCloudApi(localApi);
  const route = <T>(cloudFn: () => Promise<T>, localFn: () => Promise<T>) =>
    c.withCloudData(cloudFn, localFn);

  return {
    vocabulary: {
      load: () =>
        route(
          () => c.loadVocabulary(),
          () => localApi.vocabulary.load(),
        ),
    },
    words: {
      list: (f?: WordListFilters) =>
        route(
          () => c.listWords(f),
          () => localApi.words.list(f),
        ),
      create: (i: WordInput) =>
        route(
          () => c.createWord(i),
          () => localApi.words.create(i),
        ),
      update: (id: string, i: WordInput) =>
        route(
          () => c.updateWord(id, i),
          () => localApi.words.update(id, i),
        ),
      delete: (id: string) =>
        route(
          () => c.deleteWord(id),
          () => localApi.words.delete(id),
        ),
    },
    tags: {
      list: () =>
        route(
          () => c.listTags(),
          () => localApi.tags.list(),
        ),
      create: (name: string) =>
        route(
          () => c.createTag(name),
          () => localApi.tags.create(name),
        ),
    },
    recordings: {
      saveForWord: (i: RecordingSaveInput) =>
        route(
          () => c.saveRecording(i),
          () => localApi.recordings.saveForWord(i),
        ),
      getPlaybackUrl: (id: string) =>
        route(
          () => c.getPlaybackUrl(id),
          () => localApi.recordings.getPlaybackUrl(id),
        ),
      readForWord: (id: string) => localApi.recordings.readForWord?.(id) ?? Promise.resolve(null),
    },
    auth: {
      getState: () => c.getAuthState(),
      signIn: (i: AuthInput) => c.authenticate("signIn", i),
      signUp: (i: AuthInput) => c.authenticate("signUp", i),
      sendVerificationEmail: () => c.sendVerificationEmail(),
      signOut: () => c.signOut(),
    },
    cloudSync: {
      getStatus: () => c.getStatus(),
      enable: () => c.enableCloudSync(),
      disable: () => c.disableCloudSync(),
      refresh: () => c.refresh(),
      subscribe: (l: CloudSyncChangeListener) => c.subscribe(l),
    },
    monitor: {
      getSnapshot: () => c.getMonitorSnapshot(),
      submitSnapshot: (s: MonitorSnapshot) => c.submitMonitorSnapshot(s),
    },
  };
}

class FirebaseCloudApi {
  constructor(private readonly localApi: VocabApi) {}
  private isCloudEnabled = () => localStorage.getItem(CLOUD_MODE_KEY) === "cloud";

  async withCloudData<T>(cloudAction: () => Promise<T>, localAction: () => Promise<T>): Promise<T> {
    if (!this.isCloudEnabled()) return localAction();
    if (await getActiveAuthUser((await getRuntime()).auth)) return cloudAction();
    localStorage.setItem(CLOUD_MODE_KEY, "local");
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
    localStorage.setItem(CLOUD_MODE_KEY, "local");
    return { user: mapUser(user) };
  }

  async sendVerificationEmail(): Promise<AuthState> {
    const user = await getActiveAuthUser((await getRuntime()).auth);
    if (!user) throw new Error("请先登录后再发送验证邮件");
    await sendEmailVerification(user);
    return { user: mapUser(user) };
  }

  async signOut(): Promise<AuthState> {
    localStorage.setItem(CLOUD_MODE_KEY, "local");
    await firebaseSignOut((await getRuntime()).auth);
    return { user: null };
  }

  async getStatus(): Promise<CloudSyncStatus> {
    const user = mapUser(await getActiveAuthUser((await getRuntime()).auth));
    const isEnabled = this.isCloudEnabled() && Boolean(user);
    if (this.isCloudEnabled() && !isEnabled) localStorage.setItem(CLOUD_MODE_KEY, "local");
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
      await this.importLocalLibrary(user.uid);
      await setDoc(
        userDocRef,
        { libraryInitialized: true, updatedAt: new Date().toISOString() },
        { merge: true },
      );
    }
    localStorage.setItem(CLOUD_MODE_KEY, "cloud");
    await this.processRecordingQueue(user.uid);
    return this.getStatus();
  }

  disableCloudSync = async (): Promise<CloudSyncStatus> => {
    localStorage.setItem(CLOUD_MODE_KEY, "local");
    return this.getStatus();
  };

  async refresh(): Promise<CloudSyncStatus> {
    const user = await getActiveAuthUser((await getRuntime()).auth);
    if (user) {
      await user.reload();
      await this.processRecordingQueue(user.uid);
    }
    return this.getStatus();
  }

  async getMonitorSnapshot(): Promise<MonitorSnapshot> {
    const checkedAt = new Date().toISOString();
    let uid: string | null = null;
    const authCheck = await timedCheck("auth", async () => {
      const user = await getActiveAuthUser((await getRuntime()).auth);
      uid = user?.uid ?? null;
      if (!user)
        return {
          status: this.isCloudEnabled() ? "down" : "unknown",
          message: this.isCloudEnabled()
            ? "cloud mode is enabled but no active auth user was found"
            : "no cloud user is signed in",
        };
      await user.getIdToken(false);
      return { status: "ok", message: "active Firebase auth session" };
    });

    const queued = uid ? await listQueued(uid).catch(() => []) : [];
    const pending = queued.length;
    const failed = queued.filter((u) => Boolean(u.error)).length;
    const checks: HealthCheckResult[] = [
      authCheck,
      await timedCheck("firestore", async () => {
        if (!uid) return { status: "unknown", message: "Firestore check needs a signed-in user" };
        const { db } = await getRuntime();
        await Promise.all([
          getDocs(
            query(collection(db, userTagsPath(uid)), where("deletedAt", "==", null), limit(1)),
          ),
          getDocs(
            query(collection(db, userWordsPath(uid)), where("deletedAt", "==", null), limit(1)),
          ),
        ]);
        return { status: "ok", message: "user vocabulary collections are readable" };
      }),
      await timedCheck("storage", async () => {
        if (!uid) return { status: "unknown", message: "Storage check needs a signed-in user" };
        await getRuntime();
        if (!navigator.onLine)
          return {
            status: "degraded",
            message: "browser reports offline; recording uploads will stay queued",
          };
        if (failed)
          return {
            status: "degraded",
            message: `${failed} recording upload${failed === 1 ? "" : "s"} previously failed`,
          };
        if (pending)
          return {
            status: "degraded",
            message: `${pending} recording upload${pending === 1 ? "" : "s"} waiting in the local queue`,
          };
        return { status: "ok", message: "Storage SDK is initialized; no queued recording uploads" };
      }),
      await timedCheck("functions", async () => {
        const res = await fetchWithTimeout(
          `${(await getRuntime()).functionsBaseUrl}/monitorHealth`,
        );
        return res.ok
          ? { status: "ok", message: "monitorHealth responded" }
          : {
              status: res.status >= 500 ? "down" : "degraded",
              message: `monitorHealth returned HTTP ${res.status}`,
              errorCode: `http-${res.status}`,
            };
      }),
      queueCheck(pending, failed),
    ];

    return {
      schemaVersion: 1,
      appVersion: import.meta.env.VITE_APP_VERSION?.trim() || "dev",
      platform: window.vocabApi ? "electron" : "web",
      checkedAt,
      mode: this.isCloudEnabled() && uid ? "cloud" : "local",
      uidHash: uid ? await hashUid(uid) : null,
      isOnline: navigator.onLine,
      pendingRecordingUploads: pending,
      failedRecordingUploads: failed,
      checks,
    };
  }

  async submitMonitorSnapshot(snapshot: MonitorSnapshot): Promise<MonitorSubmitResult> {
    const { auth, functionsBaseUrl } = await getRuntime();
    const user = await getActiveAuthUser(auth);
    if (!user) throw new Error("请先登录后再上报诊断");
    const res = await fetchWithTimeout(`${functionsBaseUrl}/monitorIngest`, {
      method: "POST",
      headers: {
        authorization: `Bearer ${await user.getIdToken(false)}`,
        "content-type": "application/json",
      },
      body: JSON.stringify(snapshot),
    });
    if (!res.ok) throw new Error(`诊断上报失败：HTTP ${res.status}`);
    return res.json().catch(() => ({ accepted: true })) as Promise<MonitorSubmitResult>;
  }

  async subscribe(listener: CloudSyncChangeListener): Promise<CloudSyncUnsubscribe> {
    const { db, auth } = await getRuntime();
    const user = await getActiveAuthUser(auth);
    if (!user || !this.isCloudEnabled()) return () => undefined;
    const sub = (p: string) => (next: () => void, err: () => void) =>
      onSnapshot(query(collection(db, p), where("deletedAt", "==", null)), next, err);
    return createCoalescedSubscription(
      [sub(userTagsPath(user.uid)), sub(userWordsPath(user.uid))],
      listener,
    );
  }

  async loadVocabulary(): Promise<VocabularyLibrary> {
    const { db, auth } = await getRuntime();
    const uid = requireUid(auth.currentUser);
    await this.processRecordingQueue(uid).catch(() => undefined);
    const [tagSnap, wordSnap, queued] = await Promise.all([
      getDocs(query(collection(db, userTagsPath(uid)), where("deletedAt", "==", null))),
      getDocs(query(collection(db, userWordsPath(uid)), where("deletedAt", "==", null))),
      listQueued(uid),
    ]);
    const queuedByWord = new Map(queued.map((item) => [item.wordId, item]));
    return buildCloudVocabulary(tagSnap.docs, wordSnap.docs, (word) => {
      const q = queuedByWord.get(word.id);
      return q
        ? {
            ...word,
            hasRecording: true,
            audioDurationMs: q.durationMs,
            recordingUploadStatus: q.error ? "failed" : "queued",
          }
        : word;
    });
  }

  listTags = async (): Promise<TagRecord[]> => (await this.loadVocabulary()).tags;
  listWords = async (filters: WordListFilters = {}): Promise<WordRecord[]> =>
    filterWords((await this.loadVocabulary()).words, filters);

  async createTag(name: string): Promise<TagRecord> {
    const { db, auth } = await getRuntime();
    const uid = requireUid(auth.currentUser);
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
    await setDoc(doc(db, userTagsPath(uid), id), tagDoc);
    return cloudTagToRecord(id, tagDoc, 0, true);
  }

  async createWord(input: WordInput): Promise<WordRecord> {
    const { db, auth } = await getRuntime();
    const now = new Date().toISOString();
    const id = createId();
    await setDoc(doc(db, userWordsPath(requireUid(auth.currentUser)), id), {
      text: normalizeWordText(input.text),
      tagId: normalizeTagId(input.tagId),
      toneNote: input.toneNote.trim(),
      recording: null,
      createdAt: now,
      updatedAt: now,
      deletedAt: null,
    } satisfies CloudWordDocument);
    return this.requireWord(id);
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
    await this.processRecordingQueue(uid).catch(() => undefined);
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

  private async importLocalLibrary(uid: string): Promise<void> {
    const { db, storage } = await getRuntime();
    const [tags, words] = await Promise.all([
      this.localApi.tags.list(),
      this.localApi.words.list(),
    ]);
    const now = new Date().toISOString();
    await Promise.all(
      tags.map((t) =>
        setDoc(doc(db, userTagsPath(uid), t.id), {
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
        const recording = w.hasRecording ? await this.readLocalRecording(w.id) : null;
        if (recording) {
          const uploadId = createId();
          const storagePath = recordingStoragePath(
            uid,
            w.id,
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
              durationMs: w.audioDurationMs ?? 0,
              uploadedAt: new Date().toISOString(),
            };
          } catch {
            await putQueued(uid, {
              id: `${uid}-${w.id}-${uploadId}`,
              wordId: w.id,
              blob: recording.blob,
              mimeType: recording.mimeType,
              durationMs: w.audioDurationMs ?? 0,
              storagePath,
              createdAt: now,
              updatedAt: now,
              error: null,
            });
          }
        }
        await setDoc(doc(db, userWordsPath(uid), w.id), wordDoc);
      }),
    );
  }

  private async readLocalRecording(
    wordId: string,
  ): Promise<{ blob: Blob; mimeType: string } | null> {
    const directRead = this.localApi.recordings.readForWord;
    try {
      if (directRead) {
        const data = await directRead(wordId);
        if (!data) return null;
        const mimeType = data.mimeType || "audio/webm";
        return { blob: new Blob([data.audioBuffer], { type: mimeType }), mimeType };
      }
      const playbackUrl = await this.localApi.recordings.getPlaybackUrl(wordId);
      if (!playbackUrl) return null;
      const res = await fetch(playbackUrl);
      if (!res.ok) return null;
      const blob = await res.blob();
      return { blob, mimeType: blob.type || "audio/webm" };
    } catch (caught) {
      console.warn("Failed to read local recording for cloud import", {
        wordId,
        error: errorMessage(caught),
      });
      return null;
    }
  }

  private async requireWord(id: string): Promise<WordRecord> {
    const word = (await this.listWords()).find((w) => w.id === id);
    if (!word) throw new Error("词条不存在");
    return word;
  }

  private async processRecordingQueue(uid: string): Promise<void> {
    if (!navigator.onLine) return;
    const { db, storage } = await getRuntime();
    for (const u of await listQueued(uid)) {
      try {
        await uploadBytes(ref(storage, u.storagePath), u.blob, { contentType: u.mimeType });
        const now = new Date().toISOString();
        await updateDoc(doc(db, userWordsPath(uid), u.wordId), {
          recording: {
            storagePath: u.storagePath,
            mimeType: u.mimeType,
            durationMs: u.durationMs,
            uploadedAt: now,
          },
          updatedAt: now,
        });
        await deleteQueued(uid, u.id);
      } catch (caught) {
        await putQueued(uid, {
          ...u,
          error: errorMessage(caught),
          updatedAt: new Date().toISOString(),
        });
      }
    }
  }
}

const getRuntime = () =>
  (runtimePromise ??= Promise.resolve().then(() => {
    const config = getFirebaseWebConfig();
    const app = initializeApp(config);
    const configuredUrl = import.meta.env.VITE_FIREBASE_FUNCTIONS_BASE_URL?.trim();
    return {
      app,
      auth: getAuth(app),
      storage: getStorage(app),
      db: initializeFirestore(app, {
        localCache: persistentLocalCache({ tabManager: persistentSingleTabManager(undefined) }),
      }),
      functionsBaseUrl: configuredUrl
        ? configuredUrl.replace(/\/+$/, "")
        : `https://us-central1-${config.projectId}.cloudfunctions.net`,
    };
  }));

const ensureAuthPersistence = (auth: Auth) =>
  (authPersistencePromise ??= setPersistence(auth, browserLocalPersistence));

async function getActiveAuthUser(auth: Auth): Promise<User | null> {
  await ensureAuthPersistence(auth);
  const user = auth.currentUser;
  if (!user) return null;
  const lastMs = user.metadata?.lastSignInTime ? Date.parse(user.metadata.lastSignInTime) : NaN;
  if (Number.isFinite(lastMs) && Date.now() - lastMs > MAX_AUTH_AGE_MS) {
    localStorage.setItem(CLOUD_MODE_KEY, "local");
    await firebaseSignOut(auth);
    return null;
  }
  return user;
}

const mapUser = (u: User | null): CloudUser | null =>
  u ? { uid: u.uid, email: u.email, emailVerified: u.emailVerified } : null;
const requireUid = (u: User | null) => {
  if (!u) throw new Error("请先登录后再使用云同步");
  return u.uid;
};

async function timedCheck(
  service: HealthService,
  check: () => Promise<{ status: HealthStatus; message: string; errorCode?: string | null }>,
): Promise<HealthCheckResult> {
  const startedAt = performance.now();
  const checkedAt = new Date().toISOString();
  try {
    const r = await check();
    return {
      service,
      status: r.status,
      latencyMs: Math.max(0, Math.round(performance.now() - startedAt)),
      checkedAt,
      message: r.message,
      errorCode: r.errorCode ?? null,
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

function queueCheck(pending: number, failed: number): HealthCheckResult {
  const checkedAt = new Date().toISOString();
  if (failed)
    return {
      service: "recordingQueue",
      status: "degraded",
      latencyMs: null,
      checkedAt,
      message: `${failed} recording upload${failed === 1 ? "" : "s"} failed`,
      errorCode: "recording-queue-failed",
    };
  if (pending)
    return {
      service: "recordingQueue",
      status: "degraded",
      latencyMs: null,
      checkedAt,
      message: `${pending} recording upload${pending === 1 ? "" : "s"} pending`,
      errorCode: "recording-queue-pending",
    };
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
  if (crypto.subtle) {
    const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(uid));
    return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0"))
      .join("")
      .slice(0, 32);
  }
  let hash = 2166136261;
  for (let i = 0; i < uid.length; i++) hash = Math.imul(hash ^ uid.charCodeAt(i), 16777619);
  return `fnv-${(hash >>> 0).toString(16).padStart(8, "0")}`;
}

const idbReq = <T = unknown>(req: IDBRequest<T>) =>
  new Promise<T>((res, rej) => {
    req.onerror = () => rej(req.error);
    req.onsuccess = () => res(req.result);
  });

async function withQueueStore<T>(
  mode: IDBTransactionMode,
  fallback: T,
  fn: (store: IDBObjectStore) => Promise<T>,
): Promise<T> {
  if (typeof indexedDB === "undefined") return fallback;
  const req = indexedDB.open(QUEUE_DB_NAME, 1);
  req.onupgradeneeded = () => {
    if (!req.result.objectStoreNames.contains(QUEUE_STORE)) {
      const s = req.result.createObjectStore(QUEUE_STORE, { keyPath: "id" });
      s.createIndex("uid", "uid", { unique: false });
      s.createIndex("uid_wordId", ["uid", "wordId"], { unique: false });
    }
  };
  const db = await idbReq(req);
  try {
    return await fn(db.transaction(QUEUE_STORE, mode).objectStore(QUEUE_STORE));
  } finally {
    db.close();
  }
}

const putQueued = (uid: string, u: QueuedUpload) =>
  withQueueStore("readwrite", undefined, async (s) => {
    await idbReq(s.put({ ...u, uid }));
  });
const listQueued = (uid: string) =>
  withQueueStore<QueuedUpload[]>("readonly", [], (s) =>
    idbReq(s.index("uid").getAll(uid) as IDBRequest<StoredUpload[]>),
  );
const countQueued = (uid: string) =>
  withQueueStore("readonly", 0, (s) => idbReq<number>(s.index("uid").count(uid)));
const getQueuedForWord = (uid: string, wordId: string) =>
  withQueueStore<QueuedUpload | null>(
    "readonly",
    null,
    async (s) =>
      (await idbReq<StoredUpload[]>(s.index("uid_wordId").getAll([uid, wordId])))[0] ?? null,
  );
const deleteQueued = (uid: string, id: string) =>
  withQueueStore("readwrite", undefined, async (s) => {
    if ((await idbReq<StoredUpload | undefined>(s.get(id)))?.uid === uid)
      await idbReq(s.delete(id));
  });
