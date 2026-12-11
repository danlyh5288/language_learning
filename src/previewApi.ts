import { TAG_COLORS } from "../shared/firebaseSchema";
import type { TagRecord, VocabApi, VocabularyLibrary, WordRecord } from "../shared/types";
import { createId, filterWords } from "../shared/vocabulary";

type PreviewState = { tags: TagRecord[]; words: WordRecord[] };

const PREVIEW_STORAGE_KEY = "pronunciation-vault-preview-state";
const previewRecordingUrls = new Map<string, string>();

export function createPreviewApi(): VocabApi {
  const clone = (state: PreviewState): VocabularyLibrary => {
    const fresh = withFreshCounts(state);
    return {
      words: fresh.words.map((word) => ({ ...word })),
      tags: fresh.tags.map((tag) => ({ ...tag })),
    };
  };

  return {
    vocabulary: { load: async () => clone(loadPreviewState()) },
    words: {
      list: async (filters) => filterWords(clone(loadPreviewState()).words, filters),
      create: async (input) => {
        const state = loadPreviewState();
        const now = new Date().toISOString();
        const tag = state.tags.find((item) => item.id === input.tagId);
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
        const word = state.words.find((item) => item.id === id);
        if (!word) throw new Error("词条不存在");
        const tag = state.tags.find((item) => item.id === input.tagId);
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
        savePreviewState({ ...state, words: state.words.filter((item) => item.id !== id) });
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
        const existing = state.tags.find(
          (item) => item.name.toLowerCase() === normalized.toLowerCase(),
        );
        if (existing) return existing;
        const tag: TagRecord = {
          id: createId(),
          name: normalized,
          color: TAG_COLORS[state.tags.length % TAG_COLORS.length],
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
        const word = state.words.find((item) => item.id === input.wordId);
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
  const tagsById = new Map(state.tags.map((tag) => [tag.id, tag]));
  return {
    words: state.words.map((word) => {
      const tag = word.tagId ? tagsById.get(word.tagId) : null;
      return { ...word, tagName: tag?.name ?? null, tagColor: tag?.color ?? null };
    }),
    tags: state.tags.map((tag) => ({
      ...tag,
      wordCount: state.words.filter((word) => word.tagId === tag.id).length,
    })),
  };
}
