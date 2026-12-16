import { useCallback, useEffect, useMemo, useState } from "react";
import type { WordInput, WordRecord } from "../../shared/types";
import { api } from "../api";
import { useAppStore, useAppStoreApi } from "../store";
import { formatAppError } from "../utils/errors";

export type PendingRecording = { blob: Blob; durationMs: number; url: string };

const emptyDraft: WordInput = { text: "", tagId: null, toneNote: "" };
const defaultLoadPlaybackUrl = (wordId: string) => api.recordings.getPlaybackUrl(wordId);

function draftFromWord(word: WordRecord | null): WordInput {
  return word ? { text: word.text, tagId: word.tagId, toneNote: word.toneNote } : emptyDraft;
}

export function useWordDraft(
  selectedWord: WordRecord | null,
  isCreating: boolean,
  loadPlaybackUrl: (wordId: string) => Promise<string | null> = defaultLoadPlaybackUrl,
) {
  const store = useAppStoreApi();
  const allWords = useAppStore((s) => s.allWords);

  const [draft, setDraft] = useState<WordInput>(() => draftFromWord(selectedWord));
  const [newTagName, setNewTagName] = useState("");
  const [pendingRecording, setPendingRecording] = useState<PendingRecording | null>(null);
  const [fetchedPlayback, setFetchedPlayback] = useState<{
    key: string;
    url: string | null;
  } | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const hasPendingRecording = pendingRecording !== null;
  const savedRecordingKey =
    selectedWord?.hasRecording && !hasPendingRecording
      ? `${selectedWord.id}:${selectedWord.updatedAt}`
      : null;
  const savedRecordingWordId = selectedWord?.id;

  useEffect(() => {
    if (!savedRecordingKey || !savedRecordingWordId) return;
    let cancelled = false;
    loadPlaybackUrl(savedRecordingWordId).then(
      (url) => {
        if (!cancelled) setFetchedPlayback({ key: savedRecordingKey, url });
      },
      (caught) => {
        if (!cancelled) {
          setFetchedPlayback({ key: savedRecordingKey, url: null });
          setError(formatAppError(caught, store.getState().i18n));
        }
      },
    );
    return () => {
      cancelled = true;
    };
  }, [loadPlaybackUrl, savedRecordingKey, savedRecordingWordId, store]);

  const hasCurrentFetchedPlayback =
    savedRecordingKey !== null && fetchedPlayback?.key === savedRecordingKey;
  const isLoadingPlayback = savedRecordingKey !== null && !hasCurrentFetchedPlayback;
  const playbackUrl =
    pendingRecording?.url ?? (hasCurrentFetchedPlayback ? fetchedPlayback.url : null);

  useEffect(
    () => () => {
      if (pendingRecording) URL.revokeObjectURL(pendingRecording.url);
    },
    [pendingRecording],
  );

  const duplicateWord = useMemo(() => {
    const normalized = isSaving ? "" : draft.text.trim();
    return normalized
      ? (allWords.find((word) => word.text === normalized && word.id !== selectedWord?.id) ?? null)
      : null;
  }, [allWords, draft.text, isSaving, selectedWord?.id]);

  const canSave = draft.text.trim().length > 0 && !isSaving;

  const clearPendingRecording = useCallback(() => {
    setPendingRecording((cur) => {
      if (cur) URL.revokeObjectURL(cur.url);
      return null;
    });
  }, []);

  const updateDraft = useCallback((partial: Partial<WordInput>) => {
    setDraft((cur) => ({ ...cur, ...partial }));
    setMessage(null);
  }, []);

  const previewRecording = useCallback(
    (blob: Blob, durationMs: number) => {
      clearPendingRecording();
      setPendingRecording({ blob, durationMs, url: URL.createObjectURL(blob) });
      setMessage(store.getState().i18n.status.newRecordingPending);
    },
    [clearPendingRecording, store],
  );

  const createTag = useCallback(async () => {
    const normalized = newTagName.trim();
    if (!normalized) return;
    try {
      const tag = await api.tags.create(normalized);
      setDraft((cur) => ({ ...cur, tagId: tag.id }));
      setNewTagName("");
      await store.getState().reloadLibrary();
    } catch (caught) {
      setError(formatAppError(caught, store.getState().i18n));
    }
  }, [newTagName, store]);

  const saveDraft = useCallback(async () => {
    if (!canSave) return;
    setIsSaving(true);
    setError(null);
    setMessage(null);
    try {
      let saved =
        isCreating || !selectedWord
          ? await api.words.create(draft)
          : await api.words.update(selectedWord.id, draft);
      if (pendingRecording) {
        saved = await api.recordings.saveForWord({
          wordId: saved.id,
          audioBuffer: await pendingRecording.blob.arrayBuffer(),
          mimeType: pendingRecording.blob.type || "audio/webm",
          durationMs: pendingRecording.durationMs,
        });
        clearPendingRecording();
      }
      store.getState().selectSavedWord(saved);
      setDraft(draftFromWord(saved));
      setMessage(store.getState().i18n.status.saved);
      await store.getState().reloadLibrary();
    } catch (caught) {
      setError(formatAppError(caught, store.getState().i18n));
    } finally {
      setIsSaving(false);
    }
  }, [canSave, clearPendingRecording, draft, isCreating, pendingRecording, selectedWord, store]);

  const deleteSelectedWord = useCallback(async () => {
    if (!selectedWord) return;
    const { i18n, deleteWord } = store.getState();
    if (!window.confirm(i18n.detail.deleteConfirm(selectedWord.text))) return;
    clearPendingRecording();
    const ok = await deleteWord(selectedWord.id);
    if (!ok) setError(store.getState().libraryError);
  }, [clearPendingRecording, selectedWord, store]);

  return {
    draft,
    newTagName,
    setNewTagName,
    pendingRecording,
    playbackUrl,
    isLoadingPlayback,
    isSaving,
    message,
    error,
    duplicateWord,
    canSave,
    updateDraft,
    clearPendingRecording,
    previewRecording,
    createTag,
    saveDraft,
    deleteSelectedWord,
  };
}
