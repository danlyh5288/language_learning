import { TAG_COLORS } from "../shared/firebaseSchema";
import type {
  AuthState,
  HealthCheckResult,
  HealthStatus,
  MonitorSnapshot,
  TagRecord,
  VocabApi,
  VocabularyLibrary,
  WordRecord,
} from "../shared/types";
import { createId, createLocalCloudStatus, filterWords } from "../shared/vocabulary";

type PreviewState = { tags: TagRecord[]; words: WordRecord[] };

const PREVIEW_STORAGE_KEY = "pronunciation-vault-preview-state";
const CLOUD_MODE_KEY = "pronunciation-vault-cloud-mode";
const previewRecordingUrls = new Map<string, string>();
const baseApi = window.vocabApi ?? createPreviewApi();
let cloudApiPromise: Promise<VocabApi> | null = null;

export const api: VocabApi =
  import.meta.env.MODE === "test" ? baseApi : createLazyFirebaseApi(baseApi);
export const isElectronRuntime = Boolean(window.vocabApi);

function createLazyFirebaseApi(localApi: VocabApi): VocabApi {
  const isCloud = () => localStorage.getItem(CLOUD_MODE_KEY) === "cloud";
  const getCloud = () =>
    (cloudApiPromise ??= import("./firebaseCloudApi").then((m) =>
      m.createFirebaseAwareApi(localApi),
    ));
  const pick = async <T>(fn: (target: VocabApi) => Promise<T>) =>
    fn(isCloud() ? await getCloud() : localApi);
  const callAuth = async (fn: (auth: NonNullable<VocabApi["auth"]>) => Promise<AuthState>) =>
    (await getCloud()).auth ? fn((await getCloud()).auth!) : { user: null };
  const requireCloud = async <T>(fn: (cloud: VocabApi) => Promise<T> | undefined, err: string) =>
    (await fn(await getCloud())) ?? Promise.reject(new Error(err));

  return {
    vocabulary: { load: () => pick((t) => t.vocabulary.load()) },
    words: {
      list: (f) => pick((t) => t.words.list(f)),
      create: (i) => pick((t) => t.words.create(i)),
      update: (id, i) => pick((t) => t.words.update(id, i)),
      delete: (id) => pick((t) => t.words.delete(id)),
    },
    tags: {
      list: () => pick((t) => t.tags.list()),
      create: (name) => pick((t) => t.tags.create(name)),
    },
    recordings: {
      saveForWord: (i) => pick((t) => t.recordings.saveForWord(i)),
      getPlaybackUrl: (id) => pick((t) => t.recordings.getPlaybackUrl(id)),
      readForWord: async (id) => (await localApi.recordings.readForWord?.(id)) ?? null,
    },
    auth: {
      getState: () => callAuth((a) => a.getState()),
      signIn: (i) => callAuth((a) => a.signIn(i)),
      signUp: (i) => callAuth((a) => a.signUp(i)),
      sendVerificationEmail: () => callAuth((a) => a.sendVerificationEmail()),
      signOut: () => callAuth((a) => a.signOut()),
    },
    cloudSync: {
      getStatus: async () =>
        !isCloud() && !cloudApiPromise
          ? createLocalCloudStatus(navigator.onLine)
          : ((await (await getCloud()).cloudSync?.getStatus()) ??
            createLocalCloudStatus(navigator.onLine)),
      enable: () => requireCloud((c) => c.cloudSync?.enable(), "云同步不可用"),
      disable: () => requireCloud((c) => c.cloudSync?.disable(), "云同步不可用"),
      refresh: () => requireCloud((c) => c.cloudSync?.refresh(), "云同步不可用"),
      subscribe: async (l) =>
        (await (await getCloud()).cloudSync?.subscribe?.(l)) ?? (() => undefined),
    },
    monitor: {
      getSnapshot: async () =>
        !isCloud() && !cloudApiPromise
          ? localMonitorSnapshot()
          : ((await (await getCloud()).monitor?.getSnapshot()) ?? localMonitorSnapshot()),
      submitSnapshot: (s) => requireCloud((c) => c.monitor?.submitSnapshot(s), "诊断上报不可用"),
    },
  };
}

function localMonitorSnapshot(): MonitorSnapshot {
  const checkedAt = new Date().toISOString();
  const check = (
    service: HealthCheckResult["service"],
    status: HealthStatus,
    message: string,
  ): HealthCheckResult => ({
    service,
    status,
    latencyMs: null,
    checkedAt,
    message,
    errorCode: null,
  });
  return {
    schemaVersion: 1,
    appVersion: import.meta.env.VITE_APP_VERSION?.trim() || "dev",
    platform: window.vocabApi ? "electron" : "web",
    checkedAt,
    mode: "local",
    uidHash: null,
    isOnline: navigator.onLine,
    pendingRecordingUploads: 0,
    failedRecordingUploads: 0,
    checks: [
      check("auth", "unknown", "no cloud user is signed in"),
      check("firestore", "unknown", "cloud sync is not active"),
      check("storage", "unknown", "cloud sync is not active"),
      check("functions", "unknown", "cloud sync is not active"),
      check("recordingQueue", "ok", "recording upload queue is empty"),
    ],
  };
}

function createPreviewApi(): VocabApi {
  const clone = (state: PreviewState): VocabularyLibrary => {
    const fresh = withFreshCounts(state);
    return { words: fresh.words.map((w) => ({ ...w })), tags: fresh.tags.map((t) => ({ ...t })) };
  };

  return {
    vocabulary: { load: async () => clone(loadPreviewState()) },
    words: {
      list: async (filters) => filterWords(clone(loadPreviewState()).words, filters),
      create: async (input) => {
        const state = loadPreviewState();
        const now = new Date().toISOString();
        const tag = state.tags.find((t) => t.id === input.tagId);
        const word: WordRecord = {
          id: createId(),
          text: input.text.trim(),
          tagId: input.tagId,
          tagName: tag?.name ?? null,
          tagColor: tag?.color ?? null,
          toneNote: input.toneNote.trim(),
          audioDurationMs: null,
          hasRecording: false,
          createdAt: now,
          updatedAt: now,
        };
        state.words.unshift(word);
        savePreviewState(state);
        return word;
      },
      update: async (id, input) => {
        const state = loadPreviewState();
        const word = state.words.find((w) => w.id === id);
        if (!word) throw new Error("词条不存在");
        const tag = state.tags.find((t) => t.id === input.tagId);
        Object.assign(word, {
          text: input.text.trim(),
          tagId: input.tagId,
          tagName: tag?.name ?? null,
          tagColor: tag?.color ?? null,
          toneNote: input.toneNote.trim(),
          updatedAt: new Date().toISOString(),
        });
        savePreviewState(state);
        return word;
      },
      delete: async (id) => {
        const state = loadPreviewState();
        savePreviewState({ ...state, words: state.words.filter((w) => w.id !== id) });
        const url = previewRecordingUrls.get(id);
        if (url) {
          URL.revokeObjectURL(url);
          previewRecordingUrls.delete(id);
        }
      },
    },
    tags: {
      list: async () => clone(loadPreviewState()).tags,
      create: async (name) => {
        const state = loadPreviewState();
        const normalized = name.trim();
        const existing = state.tags.find((t) => t.name.toLowerCase() === normalized.toLowerCase());
        if (existing) return existing;
        const tag: TagRecord = {
          id: createId(),
          name: normalized,
          color: TAG_COLORS[state.tags.length % 5],
          wordCount: 0,
        };
        state.tags.push(tag);
        savePreviewState(state);
        return tag;
      },
    },
    recordings: {
      saveForWord: async (input) => {
        const state = loadPreviewState();
        const word = state.words.find((w) => w.id === input.wordId);
        if (!word) throw new Error("词条不存在");
        const oldUrl = previewRecordingUrls.get(input.wordId);
        if (oldUrl) URL.revokeObjectURL(oldUrl);
        previewRecordingUrls.set(
          input.wordId,
          URL.createObjectURL(new Blob([input.audioBuffer], { type: input.mimeType })),
        );
        Object.assign(word, {
          hasRecording: true,
          audioDurationMs: Math.round(input.durationMs),
          updatedAt: new Date().toISOString(),
        });
        savePreviewState(state);
        return word;
      },
      getPlaybackUrl: async (wordId) => previewRecordingUrls.get(wordId) ?? null,
      readForWord: async (wordId) => {
        const url = previewRecordingUrls.get(wordId);
        if (!url) return null;
        const blob = await (await fetch(url)).blob();
        return { audioBuffer: await blob.arrayBuffer(), mimeType: blob.type || "audio/webm" };
      },
    },
  };
}

function loadPreviewState(): PreviewState {
  const saved = localStorage.getItem(PREVIEW_STORAGE_KEY);
  if (saved) return withFreshCounts(JSON.parse(saved) as PreviewState);
  const now = new Date().toISOString();
  const seed = (id: string, text: string, tagId: string, toneNote: string): WordRecord => ({
    id,
    text,
    tagId,
    tagName: null,
    tagColor: null,
    toneNote,
    audioDurationMs: null,
    hasRecording: false,
    createdAt: now,
    updatedAt: now,
  });
  const state = withFreshCounts({
    tags: [
      { id: "tag-lesson-1", name: "第一课", color: "#2563eb", wordCount: 0 },
      { id: "tag-daily", name: "日常", color: "#059669", wordCount: 0 },
      { id: "tag-place", name: "地点", color: "#7c3aed", wordCount: 0 },
    ],
    words: [
      seed("word-1", "侬好", "tag-daily", "开口轻一点，第二字收短。"),
      seed("word-2", "辰光", "tag-lesson-1", "老师说第一个字不要拖长。"),
      seed("word-3", "弄堂", "tag-place", "后字更轻，整体往下走。"),
    ],
  });
  savePreviewState(state);
  return state;
}

const savePreviewState = (state: PreviewState) =>
  localStorage.setItem(PREVIEW_STORAGE_KEY, JSON.stringify(withFreshCounts(state)));

function withFreshCounts(state: PreviewState): PreviewState {
  const tagsById = new Map(state.tags.map((t) => [t.id, t]));
  return {
    words: state.words.map((w) => {
      const tag = w.tagId ? tagsById.get(w.tagId) : null;
      return { ...w, tagName: tag?.name ?? null, tagColor: tag?.color ?? null };
    }),
    tags: state.tags.map((t) => ({
      ...t,
      wordCount: state.words.filter((w) => w.tagId === t.id).length,
    })),
  };
}
