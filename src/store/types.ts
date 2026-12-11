import type { StateCreator } from "zustand/vanilla";
import type { AuthState, CloudSyncStatus, TagRecord, WordRecord } from "../../shared/types";
import type { I18nMessages, Locale } from "../i18n";

export type AuthMode = "signIn" | "signUp";
export type CloudAction = "enable" | "disable" | "verify" | "refresh" | "signOut";
export type EditorTarget = { mode: "idle" } | { mode: "create" } | { mode: "edit"; wordId: string };

export type LocaleSlice = {
  locale: Locale;
  i18n: I18nMessages;
  setLocale: (next: Locale) => void;
};

export type VocabularySlice = {
  allWords: WordRecord[];
  tags: TagRecord[];
  query: string;
  activeTagId: string | null;
  isLoading: boolean;
  libraryError: string | null;
  editorTarget: EditorTarget;
  editorSessionId: number;
  loadVocabulary: () => Promise<boolean>;
  reloadLibrary: () => Promise<void>;
  setQuery: (query: string) => void;
  setActiveTagId: (tagId: string | null) => void;
  clearFilters: () => void;
  setLibraryError: (error: string | null) => void;
  openWord: (wordId: string) => void;
  startNewWord: () => void;
  selectSavedWord: (word: WordRecord) => void;
  resetSelection: () => void;
  deleteWord: (wordId: string) => Promise<boolean>;
};

export type CloudSlice = {
  cloudStatus: CloudSyncStatus | null;
  authMode: AuthMode | null;
  isMonitorOpen: boolean;
  isCloudBusy: boolean;
  cloudMessage: string | null;
  cloudError: string | null;
  setCloudError: (error: string | null) => void;
  loadCloudStatus: (opts?: {
    authState?: AuthState;
    showError?: boolean;
    assumeCloudEnabled?: boolean;
  }) => Promise<void>;
  openAuthModal: (mode: AuthMode) => void;
  closeAuthModal: () => void;
  openMonitorModal: () => void;
  closeMonitorModal: () => void;
  submitAuth: (email: string, password: string) => Promise<void>;
  handleCloudAction: (action: CloudAction) => void;
};

export type AppStoreState = LocaleSlice & VocabularySlice & CloudSlice;
export type AppSliceCreator<T> = StateCreator<AppStoreState, [], [], T>;
