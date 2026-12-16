import { AlertCircle, BookOpen, Check, Plus, Save, Trash2 } from "lucide-react";
import type { WordRecord } from "../../shared/types";
import { formatDuration } from "../../shared/vocabulary";
import { useWordDraft } from "../hooks/useWordDraft";
import { selectSelectedWord, useAppStore } from "../store";
import { AudioRecorder } from "./AudioRecorder";
import { TagSelect } from "./TagSelect";

export type WordDetailPanelProps = {
  loadPlaybackUrl?: (wordId: string) => Promise<string | null>;
};

export function WordDetailPanel({ loadPlaybackUrl }: WordDetailPanelProps) {
  const i18n = useAppStore((s) => s.i18n);
  const editorTarget = useAppStore((s) => s.editorTarget);
  const editorSessionId = useAppStore((s) => s.editorSessionId);
  const selectedWord = useAppStore(selectSelectedWord);

  if (editorTarget.mode === "idle" || (editorTarget.mode === "edit" && !selectedWord)) {
    return (
      <section className="detail-panel" aria-label={i18n.detail.ariaLabel}>
        <div className="detail-title-row">
          <div>
            <span className="eyebrow">{i18n.detail.details}</span>
            <h2>{i18n.detail.selectWordTitle}</h2>
          </div>
        </div>
        <div className="empty-detail">
          <BookOpen size={36} />
          <p>{i18n.detail.empty}</p>
        </div>
      </section>
    );
  }

  return (
    <WordDetailForm
      key={editorSessionId}
      selectedWord={selectedWord}
      isCreating={editorTarget.mode === "create"}
      loadPlaybackUrl={loadPlaybackUrl}
    />
  );
}

function WordDetailForm({
  selectedWord,
  isCreating,
  loadPlaybackUrl,
}: {
  selectedWord: WordRecord | null;
  isCreating: boolean;
  loadPlaybackUrl?: (wordId: string) => Promise<string | null>;
}) {
  const i18n = useAppStore((s) => s.i18n);
  const tags = useAppStore((s) => s.tags);
  const editor = useWordDraft(selectedWord, isCreating, loadPlaybackUrl);

  return (
    <section className="detail-panel" aria-label={i18n.detail.ariaLabel}>
      <div className="detail-title-row">
        <div>
          <span className="eyebrow">{isCreating ? i18n.detail.add : i18n.detail.edit}</span>
          <h2>
            {isCreating
              ? i18n.detail.newWordTitle
              : (selectedWord?.text ?? i18n.detail.selectWordTitle)}
          </h2>
        </div>
        {selectedWord ? (
          <button
            className="icon-button danger"
            type="button"
            aria-label={i18n.detail.deleteWord}
            onClick={() => void editor.deleteSelectedWord()}
          >
            <Trash2 size={18} />
          </button>
        ) : null}
      </div>

      <label className="field">
        <span>{i18n.detail.wordLabel}</span>
        <input
          value={editor.draft.text}
          placeholder={i18n.detail.wordPlaceholder}
          onChange={(event) => editor.updateDraft({ text: event.target.value })}
        />
      </label>
      {editor.duplicateWord ? (
        <div className="inline-warning">
          <AlertCircle size={16} />
          {i18n.detail.duplicateWord(editor.duplicateWord.text)}
        </div>
      ) : null}

      <div className="field-grid">
        <div className="field">
          <span>{i18n.detail.tagLabel}</span>
          <TagSelect
            i18n={i18n}
            value={editor.draft.tagId}
            tags={tags}
            onChange={(tagId) => editor.updateDraft({ tagId })}
          />
        </div>
        <div className="field">
          <span>{i18n.detail.newTagLabel}</span>
          <div className="inline-create">
            <input
              value={editor.newTagName}
              placeholder={i18n.detail.newTagPlaceholder}
              onChange={(event) => editor.setNewTagName(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter") {
                  event.preventDefault();
                  void editor.createTag();
                }
              }}
            />
            <button
              className="icon-button"
              type="button"
              aria-label={i18n.detail.createTag}
              onClick={() => void editor.createTag()}
            >
              <Plus size={16} />
            </button>
          </div>
        </div>
      </div>

      <label className="field">
        <span>{i18n.detail.toneNoteLabel}</span>
        <textarea
          value={editor.draft.toneNote}
          placeholder={i18n.detail.toneNotePlaceholder}
          rows={5}
          onChange={(event) => editor.updateDraft({ toneNote: event.target.value })}
        />
      </label>

      <div className="audio-surface">
        <div className="audio-heading">
          <div>
            <span>{i18n.detail.pronunciationRecording}</span>
            <strong>
              {editor.pendingRecording
                ? i18n.detail.newRecording(formatDuration(editor.pendingRecording.durationMs))
                : selectedWord?.hasRecording
                  ? formatDuration(selectedWord.audioDurationMs)
                  : i18n.detail.noRecording}
            </strong>
          </div>
          {editor.pendingRecording ? (
            <span className="pending-pill">{i18n.detail.pendingSave}</span>
          ) : null}
        </div>

        <div className="audio-slot" aria-busy={editor.isLoadingPlayback || undefined}>
          {editor.isLoadingPlayback ? (
            <div className="audio-skeleton" aria-hidden="true" />
          ) : editor.playbackUrl ? (
            <audio className="audio-player" controls src={editor.playbackUrl} />
          ) : (
            <div className="audio-placeholder">{i18n.detail.audioPlaceholder}</div>
          )}
        </div>
        <span className="sr-only" role="status">
          {editor.isLoadingPlayback ? i18n.detail.loadingRecording : ""}
        </span>

        <AudioRecorder
          i18n={i18n}
          hasExistingRecording={Boolean(selectedWord?.hasRecording || editor.pendingRecording)}
          hasPendingRecording={Boolean(editor.pendingRecording)}
          idleDurationMs={
            editor.pendingRecording?.durationMs ?? selectedWord?.audioDurationMs ?? null
          }
          onDiscard={editor.clearPendingRecording}
          onPreview={editor.previewRecording}
        />
      </div>

      <footer className="detail-actions">
        <div className="status-area" role="status">
          {editor.error ? <span className="status error">{editor.error}</span> : null}
          {editor.message && !editor.error ? (
            <span className="status ok">
              <Check size={15} />
              {editor.message}
            </span>
          ) : null}
        </div>
        <button
          className="primary-button save-button"
          type="button"
          disabled={!editor.canSave}
          onClick={() => void editor.saveDraft()}
        >
          <Save size={17} />
          {editor.isSaving ? i18n.detail.saving : i18n.detail.save}
        </button>
      </footer>
    </section>
  );
}
