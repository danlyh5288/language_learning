import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Alert } from "react-native";
import type { TagRecord, WordInput } from "../../../shared/types";
import { filterWords } from "../../../shared/vocabulary";
import type {
  MobileWordRecord,
  PendingRecording,
  RecordingFileStore,
  VocabularyRepositoryApi,
} from "../data/types";
import { errorMessage } from "../format";
import { WordDetailView } from "./WordDetailView";
import { WordListView } from "./WordListView";

const emptyDraft: WordInput = { text: "", tagId: null, toneNote: "" };
type Mode = { name: "list" } | { name: "detail"; isCreating: boolean };

export function VocabularyScreen({
  repository,
  recordingFiles,
}: {
  repository: VocabularyRepositoryApi;
  recordingFiles: RecordingFileStore;
}) {
  const [allWords, setAllWords] = useState<MobileWordRecord[]>([]);
  const [tags, setTags] = useState<TagRecord[]>([]);
  const [query, setQuery] = useState("");
  const [activeTagId, setActiveTagId] = useState<string | null>(null);
  const [mode, setMode] = useState<Mode>({ name: "list" });
  const [selectedWord, setSelectedWord] = useState<MobileWordRecord | null>(null);
  const [draft, setDraft] = useState<WordInput>(emptyDraft);
  const [newTagName, setNewTagName] = useState("");
  const [pendingRecording, setPendingRecording] = useState<PendingRecording | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const mountedRef = useRef(true);

  const loadData = useCallback(async () => {
    setIsLoading(true);
    try {
      const { words: nextWords, tags: nextTags } = await repository.loadVocabulary();
      if (!mountedRef.current) return;
      setTags(nextTags);
      setAllWords(nextWords);
      setError(null);
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setIsLoading(false);
    }
  }, [repository]);

  useEffect(() => {
    mountedRef.current = true;
    void loadData();
    return () => {
      mountedRef.current = false;
    };
  }, [loadData]);

  useEffect(
    () =>
      repository.subscribe?.(() => {
        void loadData();
      }),
    [loadData, repository],
  );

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

  const words = useMemo(
    () => filterWords(allWords, { query, tagId: activeTagId }),
    [activeTagId, allWords, query],
  );
  const untaggedCount = useMemo(() => allWords.filter((word) => !word.tagId).length, [allWords]);
  const duplicateWord = useMemo(() => {
    const normalized = isSaving ? "" : draft.text.trim();
    return normalized
      ? (allWords.find((word) => word.text === normalized && word.id !== selectedWord?.id) ?? null)
      : null;
  }, [allWords, draft.text, isSaving, selectedWord?.id]);
  const canSave = draft.text.trim().length > 0 && !isSaving;

  async function discardPendingRecording() {
    const current = pendingRecording;
    setPendingRecording(null);
    if (current) await recordingFiles.deleteRecording(current.uri);
  }

  async function clearDetailState() {
    await discardPendingRecording();
    setSelectedWord(null);
    setDraft(emptyDraft);
    setNewTagName("");
    setMessage(null);
    setError(null);
  }

  function selectWord(word: MobileWordRecord) {
    void discardPendingRecording();
    setSelectedWord(word);
    setDraft({ text: word.text, tagId: word.tagId, toneNote: word.toneNote });
    setMode({ name: "detail", isCreating: false });
    setMessage(null);
    setError(null);
  }

  const startNewWord = () => {
    void clearDetailState();
    setMode({ name: "detail", isCreating: true });
  };
  const closeDetail = () => {
    void clearDetailState();
    setMode({ name: "list" });
  };
  const updateDraft = (partial: Partial<WordInput>) => {
    setDraft((cur) => ({ ...cur, ...partial }));
    setMessage(null);
  };

  async function createTag() {
    const normalized = newTagName.trim();
    if (!normalized) return;
    try {
      const tag = await repository.createTag(normalized);
      setDraft((cur) => ({ ...cur, tagId: tag.id }));
      setNewTagName("");
      await loadData();
    } catch (caught) {
      setError(errorMessage(caught));
    }
  }

  async function saveDraft() {
    if (!canSave) return;
    setIsSaving(true);
    setError(null);
    setMessage(null);
    let copiedUri: string | null = null;
    try {
      let saved =
        mode.name === "detail" && !mode.isCreating && selectedWord
          ? await repository.updateWord(selectedWord.id, draft)
          : await repository.createWord(draft);

      if (pendingRecording) {
        copiedUri = await recordingFiles.copyRecordingToLibrary(pendingRecording.uri, saved.id);
        const replacement = await repository.saveRecordingForWord({
          wordId: saved.id,
          uri: copiedUri,
          mimeType: pendingRecording.mimeType,
          durationMs: pendingRecording.durationMs,
        });
        await recordingFiles.deleteRecording(replacement.oldRecordingUri);
        await recordingFiles.deleteRecording(pendingRecording.uri);
        copiedUri = null;
        setPendingRecording(null);
        saved = replacement.word;
      }

      setSelectedWord(saved);
      setDraft({ text: saved.text, tagId: saved.tagId, toneNote: saved.toneNote });
      setMode({ name: "detail", isCreating: false });
      setMessage("已保存");
      await loadData();
    } catch (caught) {
      if (copiedUri) await recordingFiles.deleteRecording(copiedUri);
      setError(errorMessage(caught));
    } finally {
      setIsSaving(false);
    }
  }

  function confirmDelete() {
    if (!selectedWord) return;
    Alert.alert("删除词条", `删除“${selectedWord.text}”？录音也会从本机移除。`, [
      { text: "取消", style: "cancel" },
      {
        text: "删除",
        style: "destructive",
        onPress: () =>
          void (async () => {
            try {
              const deleted = await repository.deleteWord(selectedWord.id);
              await recordingFiles.deleteRecording(deleted.recordingUri);
              await clearDetailState();
              setMode({ name: "list" });
              setMessage("已删除");
              await loadData();
            } catch (caught) {
              setError(errorMessage(caught));
            }
          })(),
      },
    ]);
  }

  if (mode.name === "detail") {
    return (
      <WordDetailView
        isCreating={mode.isCreating}
        selectedWord={selectedWord}
        draft={draft}
        tags={tags}
        newTagName={newTagName}
        duplicateWord={duplicateWord}
        pendingRecording={pendingRecording}
        canSave={canSave}
        isSaving={isSaving}
        message={message}
        error={error}
        onClose={closeDetail}
        onDelete={confirmDelete}
        onDraftChange={updateDraft}
        onNewTagNameChange={setNewTagName}
        onCreateTag={() => void createTag()}
        onDiscardRecording={() => void discardPendingRecording()}
        onPreviewRecording={(recording) => {
          void discardPendingRecording();
          setPendingRecording(recording);
          setMessage("新录音待保存");
        }}
        onSave={() => void saveDraft()}
      />
    );
  }

  return (
    <WordListView
      words={words}
      totalWordCount={allWords.length}
      untaggedCount={untaggedCount}
      tags={tags}
      query={query}
      activeTagId={activeTagId}
      isLoading={isLoading}
      error={error}
      onQueryChange={setQuery}
      onSelectTag={setActiveTagId}
      onStartNewWord={startNewWord}
      onSelectWord={selectWord}
    />
  );
}
