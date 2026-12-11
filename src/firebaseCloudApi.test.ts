import { beforeEach, describe, expect, it, vi } from "vitest";
import type { VocabApi } from "../shared/types";

const firebaseMocks = vi.hoisted(() => {
  const auth = {
    currentUser: {
      uid: "user-1",
      email: "learner@example.com",
      emailVerified: false,
      metadata: {
        lastSignInTime: new Date().toISOString(),
      },
      getIdToken: vi.fn(async () => "firebase-token"),
      reload: vi.fn(async () => undefined),
    },
  };

  return {
    auth,
    createUserWithEmailAndPassword: vi.fn(),
    getDoc: vi.fn(),
    getDocs: vi.fn(),
    onSnapshot: vi.fn(),
    sendEmailVerification: vi.fn(async () => undefined),
    setDoc: vi.fn(async () => undefined),
    signInWithEmailAndPassword: vi.fn(),
    signOut: vi.fn(async () => undefined),
    uploadBytes: vi.fn(async () => undefined),
  };
});

vi.mock("firebase/app", () => ({
  initializeApp: vi.fn(() => ({})),
}));

vi.mock("firebase/auth", () => ({
  browserLocalPersistence: {},
  createUserWithEmailAndPassword: firebaseMocks.createUserWithEmailAndPassword,
  getAuth: vi.fn(() => firebaseMocks.auth),
  sendEmailVerification: firebaseMocks.sendEmailVerification,
  setPersistence: vi.fn(async () => undefined),
  signInWithEmailAndPassword: firebaseMocks.signInWithEmailAndPassword,
  signOut: firebaseMocks.signOut,
}));

vi.mock("firebase/firestore", () => ({
  collection: vi.fn((_db, path: string) => ({ path })),
  doc: vi.fn((_db, ...segments: string[]) => ({ path: segments.join("/") })),
  getDoc: firebaseMocks.getDoc,
  getDocs: firebaseMocks.getDocs,
  initializeFirestore: vi.fn(() => ({})),
  limit: vi.fn((count: number) => ({ limit: count })),
  onSnapshot: firebaseMocks.onSnapshot,
  persistentLocalCache: vi.fn(() => ({})),
  persistentSingleTabManager: vi.fn(() => ({})),
  query: vi.fn((collectionRef, ...constraints) => ({ collectionRef, constraints })),
  setDoc: firebaseMocks.setDoc,
  updateDoc: vi.fn(),
  where: vi.fn((field: string, op: string, value: unknown) => ({ field, op, value })),
}));

vi.mock("firebase/storage", () => ({
  getDownloadURL: vi.fn(),
  getStorage: vi.fn(() => ({})),
  ref: vi.fn((_storage, path: string) => ({ path })),
  uploadBytes: firebaseMocks.uploadBytes,
}));

vi.mock("./firebaseConfig", () => ({
  getFirebaseWebConfig: vi.fn(() => ({
    apiKey: "test-api-key",
    authDomain: "test.firebaseapp.com",
    projectId: "test-project",
    storageBucket: "test.appspot.com",
    messagingSenderId: "123",
    appId: "test-app",
  })),
}));

describe("Firebase cloud API", () => {
  beforeEach(() => {
    vi.resetModules();
    firebaseMocks.auth.currentUser = {
      uid: "user-1",
      email: "learner@example.com",
      emailVerified: false,
      metadata: {
        lastSignInTime: new Date().toISOString(),
      },
      getIdToken: vi.fn(async () => "firebase-token"),
      reload: vi.fn(async () => undefined),
    };
    firebaseMocks.getDoc.mockClear();
    firebaseMocks.getDocs.mockClear();
    firebaseMocks.getDocs.mockResolvedValue({ docs: [] });
    firebaseMocks.getDoc.mockResolvedValue({ data: () => undefined });
    firebaseMocks.createUserWithEmailAndPassword.mockReset();
    firebaseMocks.createUserWithEmailAndPassword.mockResolvedValue({
      user: firebaseMocks.auth.currentUser,
    });
    firebaseMocks.onSnapshot.mockReset();
    firebaseMocks.onSnapshot.mockImplementation((_query, next) => {
      next();
      return vi.fn();
    });
    firebaseMocks.sendEmailVerification.mockClear();
    firebaseMocks.setDoc.mockClear();
    firebaseMocks.signInWithEmailAndPassword.mockReset();
    firebaseMocks.signInWithEmailAndPassword.mockResolvedValue({
      user: firebaseMocks.auth.currentUser,
    });
    firebaseMocks.signOut.mockClear();
    firebaseMocks.uploadBytes.mockClear();
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response(JSON.stringify({ accepted: true }), { status: 200 })),
    );
  });

  it("treats a signed-in unverified user as cloud-capable", async () => {
    const { createFirebaseAwareApi } = await import("./firebaseCloudApi");
    const api = createFirebaseAwareApi(createLocalApi());

    await expect(api.cloudSync?.getStatus()).resolves.toMatchObject({
      mode: "local",
      user: {
        uid: "user-1",
        email: "learner@example.com",
        emailVerified: false,
      },
      isEntitled: true,
      pendingRecordingUploads: 0,
      lastSyncError: null,
    });
    expect(firebaseMocks.getDoc).not.toHaveBeenCalled();
  });

  it("uses cloud vocabulary data when cloud mode belongs to an unverified user", async () => {
    localStorage.setItem("pronunciation-vault-cloud-mode", "cloud");
    const { createFirebaseAwareApi } = await import("./firebaseCloudApi");
    const localApi = createLocalApi();
    const api = createFirebaseAwareApi(localApi);

    await expect(api.words.list()).resolves.toEqual([]);

    expect(localApi.words.list).not.toHaveBeenCalled();
    expect(firebaseMocks.getDocs).toHaveBeenCalledTimes(2);
    expect(localStorage.getItem("pronunciation-vault-cloud-mode")).toBe("cloud");
  });

  it("loads cloud vocabulary with one tag query and one word query", async () => {
    localStorage.setItem("pronunciation-vault-cloud-mode", "cloud");
    firebaseMocks.getDocs.mockImplementation(async (target) => {
      const path = target.collectionRef?.path ?? target.path;
      if (path === "users/user-1/tags") {
        return {
          docs: [
            {
              id: "tag-1",
              data: () => ({
                name: "日常",
                color: "#059669",
                createdAt: "2026-06-24T10:00:00.000Z",
                updatedAt: "2026-06-24T10:00:00.000Z",
                deletedAt: null,
              }),
              metadata: { hasPendingWrites: false },
            },
          ],
        };
      }
      return {
        docs: [
          {
            id: "word-1",
            data: () => ({
              text: "侬好",
              tagId: "tag-1",
              toneNote: "开口轻一点",
              recording: null,
              createdAt: "2026-06-24T10:00:00.000Z",
              updatedAt: "2026-06-24T10:01:00.000Z",
              deletedAt: null,
            }),
            metadata: { hasPendingWrites: false },
          },
        ],
      };
    });
    const { createFirebaseAwareApi } = await import("./firebaseCloudApi");
    const api = createFirebaseAwareApi(createLocalApi());

    await expect(api.vocabulary.load()).resolves.toEqual({
      tags: [
        {
          id: "tag-1",
          name: "日常",
          color: "#059669",
          wordCount: 1,
          hasPendingWrites: false,
        },
      ],
      words: [
        {
          id: "word-1",
          text: "侬好",
          tagId: "tag-1",
          tagName: "日常",
          tagColor: "#059669",
          toneNote: "开口轻一点",
          audioDurationMs: null,
          hasRecording: false,
          createdAt: "2026-06-24T10:00:00.000Z",
          updatedAt: "2026-06-24T10:01:00.000Z",
          syncSource: "cloud",
          hasPendingWrites: false,
          recordingUploadStatus: undefined,
        },
      ],
    });
    expect(firebaseMocks.getDocs).toHaveBeenCalledTimes(2);
  });

  it("signs in without blocking on cloud activation", async () => {
    const { createFirebaseAwareApi } = await import("./firebaseCloudApi");
    const localApi = createLocalApi();
    const api = createFirebaseAwareApi(localApi);

    await expect(
      api.auth?.signIn({ email: "learner@example.com", password: "123456" }),
    ).resolves.toEqual({
      user: {
        uid: "user-1",
        email: "learner@example.com",
        emailVerified: false,
      },
    });

    expect(firebaseMocks.signInWithEmailAndPassword).toHaveBeenCalledWith(
      firebaseMocks.auth,
      "learner@example.com",
      "123456",
    );
    expect(firebaseMocks.getDoc).not.toHaveBeenCalled();
    expect(firebaseMocks.setDoc).not.toHaveBeenCalled();
    expect(localStorage.getItem("pronunciation-vault-cloud-mode")).toBe("local");
  });

  it("enables cloud mode without entitlement when requested after auth", async () => {
    const { createFirebaseAwareApi } = await import("./firebaseCloudApi");
    const localApi = createLocalApi();
    const api = createFirebaseAwareApi(localApi);

    await expect(api.cloudSync?.enable()).resolves.toMatchObject({
      mode: "cloud",
      user: {
        uid: "user-1",
        email: "learner@example.com",
        emailVerified: false,
      },
      isEnabled: true,
    });

    expect(firebaseMocks.getDoc).toHaveBeenCalled();
    expect(firebaseMocks.setDoc).toHaveBeenCalled();
    expect(localStorage.getItem("pronunciation-vault-cloud-mode")).toBe("cloud");
  });

  it("imports local recordings through the typed desktop read API", async () => {
    const { createFirebaseAwareApi } = await import("./firebaseCloudApi");
    const localApi = createLocalApi({
      words: [
        {
          id: "word-1",
          text: "侬好",
          tagId: null,
          tagName: null,
          tagColor: null,
          toneNote: "",
          audioDurationMs: 1200,
          hasRecording: true,
          createdAt: "2026-06-24T00:00:00.000Z",
          updatedAt: "2026-06-24T00:00:00.000Z",
        },
      ],
      recordingData: {
        audioBuffer: new Uint8Array([1, 2, 3]).buffer,
        mimeType: "audio/webm",
      },
    });
    const api = createFirebaseAwareApi(localApi);

    await expect(api.cloudSync?.enable()).resolves.toMatchObject({
      mode: "cloud",
      isEnabled: true,
    });

    expect(localApi.recordings.readForWord).toHaveBeenCalledWith("word-1");
    expect(localApi.recordings.getPlaybackUrl).not.toHaveBeenCalled();
    expect(firebaseMocks.uploadBytes).toHaveBeenCalledTimes(1);
    expect(firebaseMocks.setDoc).toHaveBeenCalledWith(
      { path: "users/user-1/words/word-1" },
      expect.objectContaining({
        recording: expect.objectContaining({
          storagePath: expect.stringContaining("recordings/user-1/word-1/"),
          mimeType: "audio/webm",
          durationMs: 1200,
        }),
      }),
    );
  });

  it("does not fail cloud activation when a local recording cannot be read", async () => {
    const { createFirebaseAwareApi } = await import("./firebaseCloudApi");
    const localApi = createLocalApi({
      words: [
        {
          id: "word-1",
          text: "侬好",
          tagId: null,
          tagName: null,
          tagColor: null,
          toneNote: "",
          audioDurationMs: 1200,
          hasRecording: true,
          createdAt: "2026-06-24T00:00:00.000Z",
          updatedAt: "2026-06-24T00:00:00.000Z",
        },
      ],
      recordingReadError: new TypeError("Failed to fetch"),
    });
    const api = createFirebaseAwareApi(localApi);

    await expect(api.cloudSync?.enable()).resolves.toMatchObject({
      mode: "cloud",
      isEnabled: true,
    });

    expect(firebaseMocks.uploadBytes).not.toHaveBeenCalled();
    expect(firebaseMocks.setDoc).toHaveBeenCalledWith(
      { path: "users/user-1/words/word-1" },
      expect.objectContaining({ recording: null }),
    );
    expect(localStorage.getItem("pronunciation-vault-cloud-mode")).toBe("cloud");
  });

  it("skips initial cloud snapshots and coalesces later changes", async () => {
    localStorage.setItem("pronunciation-vault-cloud-mode", "cloud");
    const snapshotHandlers: Array<() => void> = [];
    firebaseMocks.onSnapshot.mockImplementation((_query, next) => {
      snapshotHandlers.push(next);
      next();
      return vi.fn();
    });
    const { createFirebaseAwareApi } = await import("./firebaseCloudApi");
    const listener = vi.fn();
    const api = createFirebaseAwareApi(createLocalApi());

    const unsubscribe = await api.cloudSync?.subscribe?.(listener);

    expect(firebaseMocks.onSnapshot).toHaveBeenCalledTimes(2);
    expect(listener).not.toHaveBeenCalled();

    snapshotHandlers.forEach((handler) => handler());
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(listener).toHaveBeenCalledTimes(1);
    unsubscribe?.();
  });

  it("keeps a persisted auth user whose last sign-in is within 30 days", async () => {
    firebaseMocks.auth.currentUser.metadata.lastSignInTime = new Date(
      Date.now() - 29 * 24 * 60 * 60 * 1000,
    ).toISOString();
    const { createFirebaseAwareApi } = await import("./firebaseCloudApi");
    const api = createFirebaseAwareApi(createLocalApi());

    await expect(api.auth?.getState()).resolves.toEqual({
      user: {
        uid: "user-1",
        email: "learner@example.com",
        emailVerified: false,
      },
    });
    expect(firebaseMocks.signOut).not.toHaveBeenCalled();
  });

  it("signs out a persisted auth user whose last sign-in is older than 30 days", async () => {
    localStorage.setItem("pronunciation-vault-cloud-mode", "cloud");
    firebaseMocks.auth.currentUser.metadata.lastSignInTime = new Date(
      Date.now() - 31 * 24 * 60 * 60 * 1000,
    ).toISOString();
    const { createFirebaseAwareApi } = await import("./firebaseCloudApi");
    const api = createFirebaseAwareApi(createLocalApi());

    await expect(api.auth?.getState()).resolves.toEqual({ user: null });

    expect(firebaseMocks.signOut).toHaveBeenCalledTimes(1);
    expect(localStorage.getItem("pronunciation-vault-cloud-mode")).toBe("local");
  });

  it("builds a cloud monitor snapshot without exposing raw user identifiers", async () => {
    localStorage.setItem("pronunciation-vault-cloud-mode", "cloud");
    const { createFirebaseAwareApi } = await import("./firebaseCloudApi");
    const api = createFirebaseAwareApi(createLocalApi());

    const snapshot = await api.monitor?.getSnapshot();

    expect(snapshot).toMatchObject({
      schemaVersion: 1,
      mode: "cloud",
      platform: "web",
      pendingRecordingUploads: 0,
      failedRecordingUploads: 0,
    });
    expect(snapshot?.uidHash).toMatch(/^[a-f0-9]{32}$|^fnv-[a-f0-9]{8}$/);
    expect(JSON.stringify(snapshot)).not.toContain("user-1");
    expect(JSON.stringify(snapshot)).not.toContain("learner@example.com");
    expect(snapshot?.checks.map((check) => check.service)).toEqual([
      "auth",
      "firestore",
      "storage",
      "functions",
      "recordingQueue",
    ]);
  });

  it("submits monitor snapshots through the authenticated function proxy", async () => {
    const { createFirebaseAwareApi } = await import("./firebaseCloudApi");
    const api = createFirebaseAwareApi(createLocalApi());
    const snapshot = await api.monitor?.getSnapshot();

    await expect(api.monitor?.submitSnapshot(snapshot!)).resolves.toEqual({ accepted: true });

    expect(fetch).toHaveBeenLastCalledWith(
      "https://us-central1-test-project.cloudfunctions.net/monitorIngest",
      expect.objectContaining({
        method: "POST",
        headers: expect.objectContaining({
          authorization: "Bearer firebase-token",
          "content-type": "application/json",
        }),
      }),
    );
  });

  it("creates and updates cloud words without scanning full collections", async () => {
    localStorage.setItem("pronunciation-vault-cloud-mode", "cloud");
    firebaseMocks.getDoc.mockImplementation(async (ref: { path: string }) => {
      if (ref.path === "users/user-1/tags/tag-1") {
        return {
          id: "tag-1",
          data: () => ({
            name: "日常",
            color: "#059669",
            createdAt: "2026-06-24T10:00:00.000Z",
            updatedAt: "2026-06-24T10:00:00.000Z",
            deletedAt: null,
          }),
          metadata: { hasPendingWrites: false },
        };
      }
      if (ref.path === "users/user-1/words/word-1") {
        return {
          id: "word-1",
          data: () => ({
            text: "侬好啊",
            tagId: "tag-1",
            toneNote: "轻读",
            recording: null,
            createdAt: "2026-06-24T10:00:00.000Z",
            updatedAt: "2026-06-24T10:05:00.000Z",
            deletedAt: null,
          }),
          metadata: { hasPendingWrites: false },
        };
      }
      return { id: "", data: () => undefined, metadata: { hasPendingWrites: false } };
    });

    const { createFirebaseAwareApi } = await import("./firebaseCloudApi");
    const api = createFirebaseAwareApi(createLocalApi());

    const created = await api.words.create({
      text: "侬好",
      tagId: "tag-1",
      toneNote: "开口轻一点",
    });
    expect(created).toMatchObject({
      text: "侬好",
      tagId: "tag-1",
      tagName: "日常",
      tagColor: "#059669",
      syncSource: "cloud",
    });
    expect(firebaseMocks.getDocs).not.toHaveBeenCalled();

    const updated = await api.words.update("word-1", {
      text: "侬好啊",
      tagId: "tag-1",
      toneNote: "轻读",
    });
    expect(updated).toMatchObject({
      id: "word-1",
      text: "侬好啊",
      tagName: "日常",
    });
    expect(firebaseMocks.getDocs).not.toHaveBeenCalled();
  });

  it("creates a cloud tag by querying only the tags collection", async () => {
    localStorage.setItem("pronunciation-vault-cloud-mode", "cloud");
    const { createFirebaseAwareApi } = await import("./firebaseCloudApi");
    const api = createFirebaseAwareApi(createLocalApi());

    const tag = await api.tags.create("第一课");

    expect(tag).toMatchObject({ name: "第一课", wordCount: 0 });
    expect(firebaseMocks.getDocs).toHaveBeenCalledTimes(1);
    expect(firebaseMocks.getDocs).toHaveBeenCalledWith(
      expect.objectContaining({ collectionRef: { path: "users/user-1/tags" } }),
    );
  });
});

function createLocalApi(
  options: {
    words?: Awaited<ReturnType<VocabApi["words"]["list"]>>;
    tags?: Awaited<ReturnType<VocabApi["tags"]["list"]>>;
    recordingData?: Awaited<ReturnType<NonNullable<VocabApi["recordings"]["readForWord"]>>>;
    recordingReadError?: Error;
  } = {},
): VocabApi {
  return {
    vocabulary: {
      load: vi.fn(async () => ({
        words: options.words ?? [],
        tags: options.tags ?? [],
      })),
    },
    words: {
      list: vi.fn(async () => options.words ?? []),
      create: vi.fn(),
      update: vi.fn(),
      delete: vi.fn(),
    },
    tags: {
      list: vi.fn(async () => options.tags ?? []),
      create: vi.fn(),
    },
    recordings: {
      saveForWord: vi.fn(),
      getPlaybackUrl: vi.fn(async () => null),
      readForWord: vi.fn(async () => {
        if (options.recordingReadError) {
          throw options.recordingReadError;
        }
        return options.recordingData ?? null;
      }),
    },
  };
}
