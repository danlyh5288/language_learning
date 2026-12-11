import { useCallback, useEffect, useMemo, useState } from "react";
import type { WordInput, WordRecord } from "../../shared/types";
import { api } from "../api";
import type { I18nMessages } from "../i18n";
import { formatAppError } from "../utils/errors";

export type PendingRecording = { blob: Blob; durationMs: number; url: string };

const emptyDraft: WordInput = { text: "", tagId: null, toneNote: "" };

export function useWordEditor({
  allWords,
  i18n,
  reloadLibrary,
  onError,
}: {
  allWords: WordRecord[];
  i18n: I18nMessages;
  reloadLibrary: () => Promise<void>;
  onError: (error: string | null) => void;
}) {
  const [selectedWord, setSelectedWord] = useState<WordRecord | null>(null);
  const [isCreating, setIsCreating] = useState(false);
  const [draft, setDraft] = useState<WordInput>(emptyDraft);
  const [newTagName, setNewTagName] = useState("");
  const [pendingRecording, setPendingRecording] = useState<PendingRecording | null>(null);
  const [playbackUrl, setPlaybackUrl] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    if (!selectedWord) return;
    const fresh = allWords.find((word) => word.id === selectedWord.id);
    if (!fresh) {
      setSelectedWord(null);
      setDraft(emptyDraft);
      return;
    }
    setSelectedWord(fresh);
  }, [allWords, selectedWord]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      if (pendingRecording) return setPlaybackUrl(pendingRecording.url);
      if (!selectedWord?.hasRecording) return setPlaybackUrl(null);
      const url = await api.recordings.getPlaybackUrl(selectedWord.id);
      if (!cancelled) setPlaybackUrl(url);
    })().catch((caught) => onError(formatAppError(caught, i18n)));
    return () => {
      cancelled = true;
    };
  }, [
    i18n,
    onError,
    pendingRecording,
    selectedWord?.hasRecording,
    selectedWord?.id,
    selectedWord?.updatedAt,
  ]);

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

  const resetSelection = useCallback(() => {
    setSelectedWord(null);
    setIsCreating(false);
    setDraft(emptyDraft);
  }, []);

  const updateDraft = useCallback((partial: Partial<WordInput>) => {
    setDraft((cur) => ({ ...cur, ...partial }));
    setMessage(null);
  }, []);

  const openWord = useCallback(
    (word: WordRecord | null, creating = false) => {
      clearPendingRecording();
      setIsCreating(creating);
      setSelectedWord(word);
      setDraft(word ? { text: word.text, tagId: word.tagId, toneNote: word.toneNote } : emptyDraft);
      setMessage(null);
      onError(null);
    },
    [clearPendingRecording, onError],
  );

  const previewRecording = useCallback(
    (blob: Blob, durationMs: number) => {
      clearPendingRecording();
      setPendingRecording({ blob, durationMs, url: URL.createObjectURL(blob) });
      setMessage(i18n.status.newRecordingPending);
    },
    [clearPendingRecording, i18n.status.newRecordingPending],
  );

  const createTag = useCallback(async () => {
    const normalized = newTagName.trim();
    if (!normalized) return;
    try {
      const tag = await api.tags.create(normalized);
      setDraft((cur) => ({ ...cur, tagId: tag.id }));
      setNewTagName("");
      await reloadLibrary();
    } catch (caught) {
      onError(formatAppError(caught, i18n));
    }
  }, [i18n, newTagName, onError, reloadLibrary]);

  const saveDraft = useCallback(async () => {
    if (!canSave) return;
    setIsSaving(true);
    onError(null);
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
      setIsCreating(false);
      setSelectedWord(saved);
      setDraft({ text: saved.text, tagId: saved.tagId, toneNote: saved.toneNote });
      setMessage(i18n.status.saved);
      await reloadLibrary();
    } catch (caught) {
      onError(formatAppError(caught, i18n));
    } finally {
      setIsSaving(false);
    }
  }, [
    canSave,
    clearPendingRecording,
    draft,
    i18n,
    isCreating,
    onError,
    pendingRecording,
    reloadLibrary,
    selectedWord,
  ]);

  const deleteSelectedWord = useCallback(async () => {
    if (!selectedWord || !window.confirm(i18n.detail.deleteConfirm(selectedWord.text))) return;
    try {
      await api.words.delete(selectedWord.id);
      clearPendingRecording();
      resetSelection();
      setMessage(i18n.status.deleted);
      await reloadLibrary();
    } catch (caught) {
      onError(formatAppError(caught, i18n));
    }
  }, [clearPendingRecording, i18n, onError, reloadLibrary, resetSelection, selectedWord]);

  return {
    selectedWord,
    isCreating,
    draft,
    newTagName,
    setNewTagName,
    pendingRecording,
    playbackUrl,
    isSaving,
    message,
    duplicateWord,
    canSave,
    openWord,
    resetSelection,
    updateDraft,
    clearPendingRecording,
    previewRecording,
    createTag,
    saveDraft,
    deleteSelectedWord,
  };
}
