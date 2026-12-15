const QUEUE_DB_NAME = "pronunciation-vault-cloud-recordings";
const QUEUE_STORE = "recordingUploads";

export type QueuedUpload = {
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

const idbReq = <T = unknown>(req: IDBRequest<T>) =>
  new Promise<T>((resolve, reject) => {
    req.onerror = () => reject(req.error);
    req.onsuccess = () => resolve(req.result);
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
      const store = req.result.createObjectStore(QUEUE_STORE, { keyPath: "id" });
      store.createIndex("uid", "uid", { unique: false });
      store.createIndex("uid_wordId", ["uid", "wordId"], { unique: false });
    }
  };
  const db = await idbReq(req);
  try {
    return await fn(db.transaction(QUEUE_STORE, mode).objectStore(QUEUE_STORE));
  } finally {
    db.close();
  }
}

export const putQueued = (uid: string, upload: QueuedUpload) =>
  withQueueStore("readwrite", undefined, async (store) => {
    await idbReq(store.put({ ...upload, uid }));
  });

export const replaceQueuedForWord = (uid: string, upload: QueuedUpload) =>
  withQueueStore("readwrite", undefined, async (store) => {
    await idbReq(store.put({ ...upload, uid }));
    const keys = await idbReq(store.index("uid_wordId").getAllKeys([uid, upload.wordId]));
    for (const key of keys) {
      if (key !== upload.id) await idbReq(store.delete(key));
    }
  });

export const listQueued = (uid: string) =>
  withQueueStore<QueuedUpload[]>("readonly", [], (store) =>
    idbReq(store.index("uid").getAll(uid) as IDBRequest<StoredUpload[]>),
  );

export const countQueued = (uid: string) =>
  withQueueStore("readonly", 0, (store) => idbReq<number>(store.index("uid").count(uid)));

export const getQueuedForWord = (uid: string, wordId: string) =>
  withQueueStore<QueuedUpload | null>(
    "readonly",
    null,
    async (store) =>
      (await idbReq<StoredUpload[]>(store.index("uid_wordId").getAll([uid, wordId])))[0] ?? null,
  );

export const deleteQueued = (uid: string, id: string) =>
  withQueueStore("readwrite", undefined, async (store) => {
    if ((await idbReq<StoredUpload | undefined>(store.get(id)))?.uid === uid) {
      await idbReq(store.delete(id));
    }
  });
