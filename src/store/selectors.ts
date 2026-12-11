import type { WordRecord } from "../../shared/types";
import type { AppStoreState } from "./types";

export const selectSelectedWordId = (state: AppStoreState): string | null =>
  state.editorTarget.mode === "edit" ? state.editorTarget.wordId : null;

export const selectSelectedWord = (state: AppStoreState): WordRecord | null => {
  if (state.editorTarget.mode !== "edit") return null;
  const { wordId } = state.editorTarget;
  return state.allWords.find((word) => word.id === wordId) ?? null;
};

export const selectTotalWordCount = (state: AppStoreState): number => state.allWords.length;

export const selectUntaggedCount = (state: AppStoreState): number =>
  state.allWords.reduce((count, word) => count + (word.tagId ? 0 : 1), 0);
