import { api } from "../api";
import { formatAppError } from "../utils/errors";
import type { AppSliceCreator, VocabularySlice } from "./types";

export const createVocabularySlice: AppSliceCreator<VocabularySlice> = (set, get) => ({
  allWords: [],
  tags: [],
  query: "",
  activeTagId: null,
  isLoading: true,
  libraryError: null,
  editorTarget: { mode: "idle" },
  editorSessionId: 0,

  loadVocabulary: async () => {
    set({ isLoading: true });
    try {
      const { words: nextWords, tags: nextTags } = await api.vocabulary.load();
      const { editorTarget, editorSessionId } = get();
      const selectionDeleted =
        editorTarget.mode === "edit" && !nextWords.some((word) => word.id === editorTarget.wordId);

      set({
        tags: nextTags,
        allWords: nextWords,
        libraryError: null,
        ...(selectionDeleted
          ? { editorTarget: { mode: "idle" as const }, editorSessionId: editorSessionId + 1 }
          : {}),
      });
      return true;
    } catch (caught) {
      set({ libraryError: formatAppError(caught, get().i18n) });
      return false;
    } finally {
      set({ isLoading: false });
    }
  },

  reloadLibrary: async () => {
    if (await get().loadVocabulary()) {
      void get().loadCloudStatus();
    }
  },

  setQuery: (query) => set({ query }),
  setActiveTagId: (activeTagId) => set({ activeTagId }),
  clearFilters: () => set({ activeTagId: null, query: "" }),
  setLibraryError: (libraryError) => set({ libraryError }),

  openWord: (wordId) =>
    set((state) => ({
      editorTarget: { mode: "edit", wordId },
      editorSessionId: state.editorSessionId + 1,
      libraryError: null,
    })),

  startNewWord: () =>
    set((state) => ({
      editorTarget: { mode: "create" },
      editorSessionId: state.editorSessionId + 1,
      libraryError: null,
    })),

  selectSavedWord: (word) =>
    set((state) => {
      const exists = state.allWords.some((item) => item.id === word.id);
      const allWords = exists
        ? state.allWords.map((item) => (item.id === word.id ? word : item))
        : [word, ...state.allWords];
      return {
        allWords,
        editorTarget: { mode: "edit", wordId: word.id },
      };
    }),

  resetSelection: () =>
    set((state) => ({
      editorTarget: { mode: "idle" },
      editorSessionId: state.editorSessionId + 1,
    })),

  deleteWord: async (wordId) => {
    try {
      await api.words.delete(wordId);
      get().resetSelection();
      await get().reloadLibrary();
      return true;
    } catch (caught) {
      set({ libraryError: formatAppError(caught, get().i18n) });
      return false;
    }
  },
});
