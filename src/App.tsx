import { useCallback, useEffect, useState } from "react";
import { AuthModal } from "./components/AuthModal";
import { MonitorModal } from "./components/MonitorModal";
import { Sidebar } from "./components/Sidebar";
import { WordDetailPanel } from "./components/WordDetailPanel";
import { WordListPanel } from "./components/WordListPanel";
import { useCloudSubscription, useCloudSync } from "./hooks/useCloudSync";
import { useListAudioPlayer } from "./hooks/useListAudioPlayer";
import { useLocale } from "./hooks/useLocale";
import { useVocabulary } from "./hooks/useVocabulary";
import { useWordEditor } from "./hooks/useWordEditor";

export default function App() {
  const { locale, i18n, setLocale } = useLocale();
  const [error, setError] = useState<string | null>(null);
  const [isMonitorOpen, setIsMonitorOpen] = useState(false);

  const vocabulary = useVocabulary(i18n, setError);
  const cloud = useCloudSync(i18n);

  const reloadLibrary = useCallback(async () => {
    if (await vocabulary.loadData()) {
      void cloud.loadCloudStatus();
    }
  }, [cloud.loadCloudStatus, vocabulary.loadData]);

  useEffect(() => {
    void reloadLibrary();
  }, [reloadLibrary]);

  useCloudSubscription({
    cloudStatus: cloud.cloudStatus,
    i18n,
    onRemoteChange: reloadLibrary,
    onError: cloud.setCloudError,
  });

  const editor = useWordEditor({
    allWords: vocabulary.allWords,
    i18n,
    reloadLibrary,
    onError: setError,
  });

  const listPlayer = useListAudioPlayer(i18n, setError);
  const cloudCallbacks = { reloadLibrary, resetSelection: editor.resetSelection };

  return (
    <>
      <main className="app-shell">
        <Sidebar
          i18n={i18n}
          locale={locale}
          totalWordCount={vocabulary.allWords.length}
          untaggedCount={vocabulary.untaggedCount}
          tags={vocabulary.tags}
          activeTagId={vocabulary.activeTagId}
          cloudStatus={cloud.cloudStatus}
          isCloudBusy={cloud.isCloudBusy}
          cloudMessage={cloud.cloudMessage}
          cloudError={cloud.authMode ? null : cloud.cloudError}
          onSelectTag={vocabulary.setActiveTagId}
          onLocaleChange={setLocale}
          onOpenAuth={cloud.openAuthModal}
          onOpenMonitor={() => setIsMonitorOpen(true)}
          onCloudAction={(action) => cloud.handleAction(action, cloudCallbacks)}
        />

        <WordListPanel
          i18n={i18n}
          words={vocabulary.words}
          query={vocabulary.query}
          activeTagId={vocabulary.activeTagId}
          isLoading={vocabulary.isLoading}
          selectedWordId={editor.selectedWord?.id ?? null}
          playingWordId={listPlayer.playingWordId}
          onQueryChange={vocabulary.setQuery}
          onClearFilters={vocabulary.clearFilters}
          onCreateWord={() => editor.openWord(null, true)}
          onSelectWord={(word) => editor.openWord(word)}
          onPlayWord={(word) => void listPlayer.playWordRecording(word)}
        />

        <WordDetailPanel
          i18n={i18n}
          selectedWord={editor.selectedWord}
          isCreating={editor.isCreating}
          draft={editor.draft}
          tags={vocabulary.tags}
          newTagName={editor.newTagName}
          duplicateWord={editor.duplicateWord}
          pendingRecording={editor.pendingRecording}
          playbackUrl={editor.playbackUrl}
          canSave={editor.canSave}
          isSaving={editor.isSaving}
          message={editor.message}
          error={error}
          onDraftChange={editor.updateDraft}
          onNewTagNameChange={editor.setNewTagName}
          onCreateTag={() => void editor.createTag()}
          onPreviewRecording={editor.previewRecording}
          onDiscardRecording={editor.clearPendingRecording}
          onSave={() => void editor.saveDraft()}
          onDelete={() => void editor.deleteSelectedWord()}
        />
      </main>

      {cloud.authMode ? (
        <AuthModal
          i18n={i18n}
          mode={cloud.authMode}
          busy={cloud.isCloudBusy}
          error={cloud.cloudError}
          onModeChange={cloud.openAuthModal}
          onClose={cloud.closeAuthModal}
          onSubmit={(email, password) =>
            void cloud.submitAuth(cloud.authMode!, email, password, cloudCallbacks)
          }
        />
      ) : null}

      {isMonitorOpen ? (
        <MonitorModal i18n={i18n} locale={locale} onClose={() => setIsMonitorOpen(false)} />
      ) : null}
    </>
  );
}
