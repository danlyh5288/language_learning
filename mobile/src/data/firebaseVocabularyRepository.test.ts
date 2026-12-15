import { createSqlJsAdapter } from "../test/sqlJsAdapter";
import { enqueueUpload, listQueued, replaceQueuedForWord } from "./cloudRecordingQueue";
import { FirebaseVocabularyRepository } from "./firebaseVocabularyRepository";
import { migrateVocabularyDb } from "./vocabularyRepository";

const mockState = {
  calls: [] as string[],
  previousRecordingPath: null as string | null,
  deleteError: null as Error | null,
};

jest.mock("@react-native-firebase/auth", () => ({
  getAuth: () => ({ currentUser: { uid: "user-1" } }),
}));

jest.mock("@react-native-firebase/firestore", () => ({
  collection: jest.fn(),
  doc: (_db: unknown, path: string) => ({ path }),
  getDoc: async () => ({
    data: () =>
      mockState.previousRecordingPath
        ? { recording: { storagePath: mockState.previousRecordingPath } }
        : { recording: null },
  }),
  getDocs: jest.fn(),
  getFirestore: () => ({}),
  onSnapshot: jest.fn(),
  query: jest.fn(),
  setDoc: jest.fn(),
  updateDoc: async (ref: { path: string }, data: { recording: { storagePath: string } }) => {
    mockState.calls.push(`updateDoc:${ref.path}`);
    mockState.previousRecordingPath = data.recording.storagePath;
  },
  where: jest.fn(),
}));

jest.mock("@react-native-firebase/storage", () => ({
  getStorage: () => ({}),
  ref: (_storage: unknown, path: string) => ({ path }),
  putFile: async (ref: { path: string }) => {
    mockState.calls.push(`upload:${ref.path}`);
  },
  deleteObject: async (ref: { path: string }) => {
    if (mockState.deleteError) throw mockState.deleteError;
    mockState.calls.push(`delete:${ref.path}`);
  },
}));

const newPath = "recordings/user-1/word-1/new.m4a";
const oldPath = "recordings/user-1/word-1/old.m4a";

function queuedEntry(id: string, storagePath: string, now: string) {
  return {
    id,
    wordId: "word-1",
    uri: `file://recordings/${id}.m4a`,
    storagePath,
    mimeType: "audio/m4a",
    durationMs: 1500,
    now,
  };
}

async function createQueuedRepository() {
  const db = await createSqlJsAdapter();
  await migrateVocabularyDb(db);
  await enqueueUpload(db, "user-1", queuedEntry("upload-1", newPath, "2026-12-15T10:00:00.000Z"));
  return { db, repository: new FirebaseVocabularyRepository(db) };
}

describe("FirebaseVocabularyRepository recording queue", () => {
  beforeEach(() => {
    mockState.calls = [];
    mockState.previousRecordingPath = null;
    mockState.deleteError = null;
  });

  it("deletes the replaced cloud recording after the new one is uploaded and linked", async () => {
    mockState.previousRecordingPath = oldPath;
    const { db, repository } = await createQueuedRepository();

    await repository.processRecordingQueue();

    expect(mockState.calls).toEqual([
      `upload:${newPath}`,
      "updateDoc:users/user-1/words/word-1",
      `delete:${oldPath}`,
    ]);
    expect(await listQueued(db, "user-1")).toEqual([]);
  });

  it("does not delete anything when the word had no previous recording", async () => {
    const { repository } = await createQueuedRepository();

    await repository.processRecordingQueue();

    expect(mockState.calls).toEqual([`upload:${newPath}`, "updateDoc:users/user-1/words/word-1"]);
  });

  it("keeps the upload successful when deleting the old recording fails", async () => {
    mockState.previousRecordingPath = oldPath;
    mockState.deleteError = Object.assign(new Error("missing"), {
      code: "storage/object-not-found",
    });
    const { db, repository } = await createQueuedRepository();

    await repository.processRecordingQueue();

    expect(await listQueued(db, "user-1")).toEqual([]);
  });

  it("keeps the upload successful and warns when deleting the old recording fails unexpectedly", async () => {
    mockState.previousRecordingPath = oldPath;
    mockState.deleteError = Object.assign(new Error("denied"), { code: "storage/unauthorized" });
    const warn = jest.spyOn(console, "warn").mockImplementation(() => undefined);
    const { db, repository } = await createQueuedRepository();

    await repository.processRecordingQueue();

    expect(await listQueued(db, "user-1")).toEqual([]);
    expect(warn).toHaveBeenCalledWith(
      "Failed to delete replaced cloud recording",
      expect.objectContaining({ storagePath: oldPath }),
    );
    warn.mockRestore();
  });

  it("does not delete the recording it just linked when retrying an already-linked upload", async () => {
    mockState.previousRecordingPath = newPath;
    const { repository } = await createQueuedRepository();

    await repository.processRecordingQueue();

    expect(mockState.calls.filter((call) => call.startsWith("delete:"))).toEqual([]);
  });

  it("applies queued re-recordings oldest first so the newest recording survives", async () => {
    const olderPath = "recordings/user-1/word-1/older.m4a";
    mockState.previousRecordingPath = oldPath;
    const db = await createSqlJsAdapter();
    await migrateVocabularyDb(db);
    await enqueueUpload(db, "user-1", queuedEntry("a-newer", newPath, "2026-12-15T10:05:00.000Z"));
    await enqueueUpload(
      db,
      "user-1",
      queuedEntry("z-older", olderPath, "2026-12-15T10:00:00.000Z"),
    );

    await new FirebaseVocabularyRepository(db).processRecordingQueue();

    expect(mockState.previousRecordingPath).toBe(newPath);
    expect(mockState.calls.filter((call) => call.startsWith("delete:"))).toEqual([
      `delete:${oldPath}`,
      `delete:${olderPath}`,
    ]);
  });

  it("does not process the same queue concurrently", async () => {
    mockState.previousRecordingPath = oldPath;
    const { repository } = await createQueuedRepository();

    await Promise.all([repository.processRecordingQueue(), repository.processRecordingQueue()]);

    expect(mockState.calls.filter((call) => call.startsWith("upload:"))).toEqual([
      `upload:${newPath}`,
    ]);
    expect(mockState.calls.filter((call) => call.startsWith("delete:"))).toEqual([
      `delete:${oldPath}`,
    ]);
  });
});

describe("replaceQueuedForWord", () => {
  it("drops older queued uploads for the same word but keeps other words", async () => {
    const db = await createSqlJsAdapter();
    await migrateVocabularyDb(db);
    await enqueueUpload(db, "user-1", queuedEntry("old", oldPath, "2026-12-15T10:00:00.000Z"));
    await enqueueUpload(db, "user-1", {
      ...queuedEntry("other-word", "recordings/user-1/word-2/x.m4a", "2026-12-15T10:00:00.000Z"),
      wordId: "word-2",
    });

    await replaceQueuedForWord(
      db,
      "user-1",
      queuedEntry("new", newPath, "2026-12-15T10:05:00.000Z"),
    );

    const ids = (await listQueued(db, "user-1")).map((row) => row.id).sort();
    expect(ids).toEqual(["new", "other-word"]);
  });
});
