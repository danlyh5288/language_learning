import type { TagRecord, WordRecord } from "./types";

export const TAG_COLORS = [
  "#2563eb",
  "#059669",
  "#7c3aed",
  "#d97706",
  "#dc2626",
  "#0891b2",
] as const;

export type FirebaseTimestampLike = { toDate?: () => Date; seconds?: number; nanoseconds?: number };
type CloudDate = string | FirebaseTimestampLike;

export type CloudTagDocument = {
  name: string;
  color: string;
  createdAt: CloudDate;
  updatedAt: CloudDate;
  deletedAt: CloudDate | null;
};
export type CloudRecordingDocument = {
  storagePath: string;
  mimeType: string;
  durationMs: number;
  uploadedAt: CloudDate;
};
export type CloudWordDocument = {
  text: string;
  tagId: string | null;
  toneNote: string;
  recording: CloudRecordingDocument | null;
  createdAt: CloudDate;
  updatedAt: CloudDate;
  deletedAt: CloudDate | null;
};
export type CloudLibraryDocument = { libraryInitialized: boolean; updatedAt: CloudDate };
export type CloudEntitlementDocument = {
  active: boolean;
  source: "stripe" | "app_store" | "play_billing" | "manual";
  updatedAt: CloudDate;
  expiresAt?: CloudDate | null;
};
export type RecordingUploadQueueItem = {
  id: string;
  wordId: string;
  localUri: string;
  mimeType: string;
  durationMs: number;
  storagePath: string;
  status: "queued" | "uploading" | "failed";
  error: string | null;
  createdAt: string;
  updatedAt: string;
};

export const userPath = (uid: string) => `users/${uid}`;
export const userTagsPath = (uid: string) => `${userPath(uid)}/tags`;
export const userWordsPath = (uid: string) => `${userPath(uid)}/words`;
export const cloudSyncEntitlementPath = (uid: string) => `${userPath(uid)}/entitlements/cloudSync`;
export const recordingStoragePath = (
  uid: string,
  wordId: string,
  recordingId: string,
  extension: string,
) => `recordings/${uid}/${wordId}/${recordingId}.${extension}`;

export function normalizeCloudDate(value: CloudDate | null | undefined): string | null {
  if (!value) return null;
  if (typeof value === "string") return value;
  if (typeof value.toDate === "function") return value.toDate().toISOString();
  if (typeof value.seconds === "number") {
    return new Date(
      value.seconds * 1000 + Math.round((value.nanoseconds ?? 0) / 1_000_000),
    ).toISOString();
  }
  return null;
}

export const cloudTagToRecord = (
  id: string,
  data: CloudTagDocument,
  wordCount: number,
  hasPendingWrites = false,
): TagRecord => ({
  id,
  name: data.name,
  color: data.color,
  wordCount,
  hasPendingWrites,
});

export function cloudWordToRecord(
  id: string,
  data: CloudWordDocument,
  tag: TagRecord | null,
  hasPendingWrites = false,
): WordRecord {
  const createdAt = normalizeCloudDate(data.createdAt) ?? new Date(0).toISOString();
  return {
    id,
    text: data.text,
    tagId: data.tagId,
    tagName: tag?.name ?? null,
    tagColor: tag?.color ?? null,
    toneNote: data.toneNote,
    audioDurationMs: data.recording?.durationMs ?? null,
    hasRecording: Boolean(data.recording?.storagePath),
    createdAt,
    updatedAt: normalizeCloudDate(data.updatedAt) ?? createdAt,
    syncSource: "cloud",
    hasPendingWrites,
    recordingUploadStatus: data.recording?.storagePath ? "uploaded" : undefined,
  };
}

export function extensionForMimeType(mimeType: string): string {
  if (mimeType.includes("webm")) return "webm";
  if (mimeType.includes("ogg")) return "ogg";
  if (mimeType.includes("mp4") || mimeType.includes("m4a")) return "m4a";
  if (mimeType.includes("wav")) return "wav";
  return "audio";
}

type DocSnap = { id: string; data: () => unknown; metadata: { hasPendingWrites: boolean } };

export function buildCloudVocabulary<TWord extends WordRecord>(
  tagDocs: DocSnap[],
  wordDocs: DocSnap[],
  decorateWord: (word: WordRecord, data: CloudWordDocument) => TWord,
): { words: TWord[]; tags: TagRecord[] } {
  const tagsById = new Map(
    tagDocs.map((d) => [
      d.id,
      cloudTagToRecord(d.id, d.data() as CloudTagDocument, 0, d.metadata.hasPendingWrites),
    ]),
  );
  const words = wordDocs
    .map((d) => {
      const data = d.data() as CloudWordDocument;
      return decorateWord(
        cloudWordToRecord(
          d.id,
          data,
          tagsById.get(data.tagId ?? "") ?? null,
          d.metadata.hasPendingWrites,
        ),
        data,
      );
    })
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  const counts = new Map<string, number>();
  words.forEach((w) => w.tagId && counts.set(w.tagId, (counts.get(w.tagId) ?? 0) + 1));
  const tags = Array.from(tagsById.values())
    .map((t) => ({ ...t, wordCount: counts.get(t.id) ?? 0 }))
    .sort((a, b) => a.name.localeCompare(b.name));
  return { words, tags };
}

export function createCoalescedSubscription(
  subscribeChannels: Array<(onNext: () => void, onError: () => void) => () => void>,
  listener: () => void,
): () => void {
  let timer: ReturnType<typeof setTimeout> | null = null;
  const notify = () => {
    if (timer) return;
    timer = setTimeout(() => {
      timer = null;
      listener();
    }, 0);
  };
  const unsubscribers = subscribeChannels.map((sub) => {
    let initialized = false;
    return sub(() => {
      if (!initialized) {
        initialized = true;
        return;
      }
      notify();
    }, notify);
  });
  return () => {
    if (timer) clearTimeout(timer);
    unsubscribers.forEach((fn) => fn());
  };
}
