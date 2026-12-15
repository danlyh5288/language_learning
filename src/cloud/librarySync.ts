import { doc, getDoc, setDoc, updateDoc, type DocumentReference } from "firebase/firestore";
import { deleteObject, ref, uploadBytes, type FirebaseStorage } from "firebase/storage";
import {
  extensionForMimeType,
  recordingStoragePath,
  userTagsPath,
  userWordsPath,
  type CloudTagDocument,
  type CloudWordDocument,
} from "../../shared/firebaseSchema";
import { createSerialRunner } from "../../shared/serialRunner";
import type { VocabApi } from "../../shared/types";
import { createId, errorCode, errorMessage } from "../../shared/vocabulary";
import { getRuntime } from "./firebaseRuntime";
import { deleteQueued, listQueued, putQueued, type QueuedUpload } from "./recordingUploadQueue";

export async function importLocalLibrary(localApi: VocabApi, uid: string): Promise<void> {
  const { db, storage } = await getRuntime();
  const [tags, words] = await Promise.all([localApi.tags.list(), localApi.words.list()]);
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
      const recording = word.hasRecording ? await readLocalRecording(localApi, word.id) : null;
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
          await putQueued(uid, {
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
      await setDoc(doc(db, userWordsPath(uid), word.id), wordDoc);
    }),
  );
}

const queueRunners = new Map<string, () => Promise<void>>();

export function processRecordingQueue(uid: string): Promise<void> {
  let runner = queueRunners.get(uid);
  if (!runner) {
    runner = createSerialRunner(() => drainRecordingQueue(uid));
    queueRunners.set(uid, runner);
  }
  return runner();
}

const byCreatedAt = (a: QueuedUpload, b: QueuedUpload) => a.createdAt.localeCompare(b.createdAt);

async function drainRecordingQueue(uid: string): Promise<void> {
  if (!navigator.onLine) return;
  const { db, storage } = await getRuntime();
  for (const upload of (await listQueued(uid)).sort(byCreatedAt)) {
    try {
      await uploadBytes(ref(storage, upload.storagePath), upload.blob, {
        contentType: upload.mimeType,
      });
      const wordRef = doc(db, userWordsPath(uid), upload.wordId);
      const replacedPath = await readRecordingPath(wordRef);
      const now = new Date().toISOString();
      await updateDoc(wordRef, {
        recording: {
          storagePath: upload.storagePath,
          mimeType: upload.mimeType,
          durationMs: upload.durationMs,
          uploadedAt: now,
        },
        updatedAt: now,
      });
      await deleteQueued(uid, upload.id);
      if (replacedPath && replacedPath !== upload.storagePath) {
        await deleteReplacedRecording(storage, replacedPath);
      }
    } catch (caught) {
      await putQueued(uid, {
        ...upload,
        error: errorMessage(caught),
        updatedAt: new Date().toISOString(),
      });
    }
  }
}

async function readRecordingPath(wordRef: DocumentReference): Promise<string | null> {
  try {
    const data = (await getDoc(wordRef)).data() as CloudWordDocument | undefined;
    return data?.recording?.storagePath ?? null;
  } catch {
    return null;
  }
}

async function deleteReplacedRecording(
  storage: FirebaseStorage,
  storagePath: string,
): Promise<void> {
  try {
    await deleteObject(ref(storage, storagePath));
  } catch (caught) {
    if (errorCode(caught) === "storage/object-not-found") return;
    console.warn("Failed to delete replaced cloud recording", {
      storagePath,
      error: errorMessage(caught),
    });
  }
}

async function readLocalRecording(
  localApi: VocabApi,
  wordId: string,
): Promise<{ blob: Blob; mimeType: string } | null> {
  const directRead = localApi.recordings.readForWord;
  try {
    if (directRead) {
      const data = await directRead(wordId);
      if (!data) return null;
      const mimeType = data.mimeType || "audio/webm";
      return { blob: new Blob([data.audioBuffer], { type: mimeType }), mimeType };
    }
    const playbackUrl = await localApi.recordings.getPlaybackUrl(wordId);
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
