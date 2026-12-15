import { beforeEach, describe, expect, it, vi } from "vitest";
import type { QueuedUpload } from "./recordingUploadQueue";

const mocks = vi.hoisted(() => ({
  calls: [] as string[],
  previousRecordingPath: null as string | null,
  getDocError: null as Error | null,
  queued: [] as QueuedUpload[],
  deleteObject: vi.fn(),
}));

vi.mock("firebase/firestore", () => ({
  doc: vi.fn((_db, ...segments: string[]) => ({ path: segments.join("/") })),
  getDoc: vi.fn(async () => {
    if (mocks.getDocError) throw mocks.getDocError;
    return {
      data: () =>
        mocks.previousRecordingPath
          ? { recording: { storagePath: mocks.previousRecordingPath } }
          : { recording: null },
    };
  }),
  setDoc: vi.fn(),
  updateDoc: vi.fn(async (ref: { path: string }, data: { recording: { storagePath: string } }) => {
    mocks.calls.push(`updateDoc:${ref.path}`);
    mocks.previousRecordingPath = data.recording.storagePath;
  }),
}));

vi.mock("firebase/storage", () => ({
  ref: vi.fn((_storage, path: string) => ({ path })),
  uploadBytes: vi.fn(async (ref: { path: string }) => {
    mocks.calls.push(`upload:${ref.path}`);
    await Promise.resolve();
  }),
  deleteObject: mocks.deleteObject,
}));

vi.mock("./firebaseRuntime", () => ({
  getRuntime: vi.fn(async () => ({ db: {}, storage: {} })),
}));

vi.mock("./recordingUploadQueue", () => ({
  listQueued: vi.fn(async () => mocks.queued),
  deleteQueued: vi.fn(async (_uid: string, id: string) => {
    mocks.calls.push(`dequeue:${id}`);
    mocks.queued = mocks.queued.filter((item) => item.id !== id);
  }),
  putQueued: vi.fn(async (_uid: string, item: QueuedUpload) => {
    mocks.calls.push(`requeue:${item.id}`);
  }),
}));

const newPath = "recordings/user-1/word-1/new.webm";
const oldPath = "recordings/user-1/word-1/old.webm";

function queuedUpload(overrides: Partial<QueuedUpload> = {}): QueuedUpload {
  return {
    id: "upload-1",
    wordId: "word-1",
    blob: new Blob(["audio"], { type: "audio/webm" }),
    mimeType: "audio/webm",
    durationMs: 1200,
    storagePath: newPath,
    createdAt: "2026-12-15T10:00:00.000Z",
    updatedAt: "2026-12-15T10:00:00.000Z",
    error: null,
    ...overrides,
  };
}

describe("processRecordingQueue", () => {
  beforeEach(() => {
    mocks.calls = [];
    mocks.previousRecordingPath = null;
    mocks.getDocError = null;
    mocks.queued = [queuedUpload()];
    mocks.deleteObject.mockReset();
    mocks.deleteObject.mockImplementation(async (ref: { path: string }) => {
      mocks.calls.push(`delete:${ref.path}`);
    });
  });

  it("deletes the replaced recording only after the new one is uploaded and linked", async () => {
    mocks.previousRecordingPath = oldPath;
    const { processRecordingQueue } = await import("./librarySync");

    await processRecordingQueue("user-1");

    expect(mocks.calls).toEqual([
      `upload:${newPath}`,
      "updateDoc:users/user-1/words/word-1",
      "dequeue:upload-1",
      `delete:${oldPath}`,
    ]);
  });

  it("does not delete anything when the word had no previous recording", async () => {
    const { processRecordingQueue } = await import("./librarySync");

    await processRecordingQueue("user-1");

    expect(mocks.deleteObject).not.toHaveBeenCalled();
  });

  it("keeps the upload successful when deleting the old recording fails", async () => {
    mocks.previousRecordingPath = oldPath;
    mocks.deleteObject.mockRejectedValue(
      Object.assign(new Error("not found"), { code: "storage/object-not-found" }),
    );
    const { processRecordingQueue } = await import("./librarySync");

    await processRecordingQueue("user-1");

    expect(mocks.calls).toContain("dequeue:upload-1");
    expect(mocks.calls).not.toContain("requeue:upload-1");
  });

  it("keeps the upload successful and warns when deleting the old recording fails unexpectedly", async () => {
    mocks.previousRecordingPath = oldPath;
    mocks.deleteObject.mockRejectedValue(
      Object.assign(new Error("denied"), { code: "storage/unauthorized" }),
    );
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const { processRecordingQueue } = await import("./librarySync");

    await processRecordingQueue("user-1");

    expect(mocks.calls).toContain("dequeue:upload-1");
    expect(mocks.calls).not.toContain("requeue:upload-1");
    expect(warn).toHaveBeenCalledWith(
      "Failed to delete replaced cloud recording",
      expect.objectContaining({ storagePath: oldPath }),
    );
  });

  it("does not delete the recording it just linked when retrying an already-linked upload", async () => {
    mocks.previousRecordingPath = newPath;
    const { processRecordingQueue } = await import("./librarySync");

    await processRecordingQueue("user-1");

    expect(mocks.deleteObject).not.toHaveBeenCalled();
    expect(mocks.calls).toContain("dequeue:upload-1");
  });

  it("still links the upload when the previous recording path cannot be read", async () => {
    mocks.previousRecordingPath = oldPath;
    mocks.getDocError = new Error("offline");
    const { processRecordingQueue } = await import("./librarySync");

    await processRecordingQueue("user-1");

    expect(mocks.calls).toEqual([
      `upload:${newPath}`,
      "updateDoc:users/user-1/words/word-1",
      "dequeue:upload-1",
    ]);
  });

  it("applies queued re-recordings oldest first so the newest recording survives", async () => {
    const olderPath = "recordings/user-1/word-1/older.webm";
    mocks.previousRecordingPath = oldPath;
    mocks.queued = [
      queuedUpload({ id: "a-newer", storagePath: newPath, createdAt: "2026-12-15T10:05:00.000Z" }),
      queuedUpload({
        id: "z-older",
        storagePath: olderPath,
        createdAt: "2026-12-15T10:00:00.000Z",
      }),
    ];
    const { processRecordingQueue } = await import("./librarySync");

    await processRecordingQueue("user-1");

    expect(mocks.previousRecordingPath).toBe(newPath);
    expect(mocks.deleteObject.mock.calls.map(([ref]) => ref.path)).toEqual([oldPath, olderPath]);
  });

  it("does not process the same queue concurrently", async () => {
    mocks.previousRecordingPath = oldPath;
    const { processRecordingQueue } = await import("./librarySync");

    await Promise.all([processRecordingQueue("user-1"), processRecordingQueue("user-1")]);

    expect(mocks.calls.filter((call) => call.startsWith("upload:"))).toEqual([`upload:${newPath}`]);
    expect(mocks.deleteObject).toHaveBeenCalledTimes(1);
  });
});
