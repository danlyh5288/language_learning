import { AlertCircle, BookOpen, Check, Plus, Save, Trash2 } from "lucide-react";
import type { TagRecord, WordInput, WordRecord } from "../../shared/types";
import { formatDuration } from "../../shared/vocabulary";
import type { PendingRecording } from "../hooks/useWordEditor";
import type { I18nMessages } from "../i18n";
import { AudioRecorder } from "./AudioRecorder";
import { TagSelect } from "./TagSelect";

type WordDetailPanelProps = {
  i18n: I18nMessages;
  selectedWord: WordRecord | null;
  isCreating: boolean;
  draft: WordInput;
  tags: TagRecord[];
  newTagName: string;
  duplicateWord: WordRecord | null;
  pendingRecording: PendingRecording | null;
  playbackUrl: string | null;
  canSave: boolean;
  isSaving: boolean;
  message: string | null;
  error: string | null;
  onDraftChange: (partial: Partial<WordInput>) => void;
  onNewTagNameChange: (value: string) => void;
  onCreateTag: () => void;
  onPreviewRecording: (blob: Blob, durationMs: number) => void;
  onDiscardRecording: () => void;
  onSave: () => void;
  onDelete: () => void;
};

export function WordDetailPanel({
  i18n,
  selectedWord,
  isCreating,
  draft,
  tags,
  newTagName,
  duplicateWord,
  pendingRecording,
  playbackUrl,
  canSave,
  isSaving,
  message,
  error,
  onDraftChange,
  onNewTagNameChange,
  onCreateTag,
  onPreviewRecording,
  onDiscardRecording,
  onSave,
  onDelete,
}: WordDetailPanelProps) {
  return (
    <section className="detail-panel" aria-label={i18n.detail.ariaLabel}>
      <div className="detail-title-row">
        <div>
          <span className="eyebrow">
            {isCreating ? i18n.detail.add : selectedWord ? i18n.detail.edit : i18n.detail.details}
          </span>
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
            onClick={onDelete}
          >
            <Trash2 size={18} />
          </button>
        ) : null}
      </div>

      {!selectedWord && !isCreating ? (
        <div className="empty-detail">
          <BookOpen size={36} />
          <p>{i18n.detail.empty}</p>
        </div>
      ) : (
        <>
          <label className="field">
            <span>{i18n.detail.wordLabel}</span>
            <input
              value={draft.text}
              placeholder={i18n.detail.wordPlaceholder}
              onChange={(event) => onDraftChange({ text: event.target.value })}
            />
          </label>
          {duplicateWord ? (
            <div className="inline-warning">
              <AlertCircle size={16} />
              {i18n.detail.duplicateWord(duplicateWord.text)}
            </div>
          ) : null}

          <div className="field-grid">
            <div className="field">
              <span>{i18n.detail.tagLabel}</span>
              <TagSelect
                i18n={i18n}
                value={draft.tagId}
                tags={tags}
                onChange={(tagId) => onDraftChange({ tagId })}
              />
            </div>
            <div className="field">
              <span>{i18n.detail.newTagLabel}</span>
              <div className="inline-create">
                <input
                  value={newTagName}
                  placeholder={i18n.detail.newTagPlaceholder}
                  onChange={(event) => onNewTagNameChange(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === "Enter") {
                      event.preventDefault();
                      onCreateTag();
                    }
                  }}
                />
                <button
                  className="icon-button"
                  type="button"
                  aria-label={i18n.detail.createTag}
                  onClick={onCreateTag}
                >
                  <Plus size={16} />
                </button>
              </div>
            </div>
          </div>

          <label className="field">
            <span>{i18n.detail.toneNoteLabel}</span>
            <textarea
              value={draft.toneNote}
              placeholder={i18n.detail.toneNotePlaceholder}
              rows={5}
              onChange={(event) => onDraftChange({ toneNote: event.target.value })}
            />
          </label>

          <div className="audio-surface">
            <div className="audio-heading">
              <div>
                <span>{i18n.detail.pronunciationRecording}</span>
                <strong>
                  {pendingRecording
                    ? i18n.detail.newRecording(formatDuration(pendingRecording.durationMs))
                    : selectedWord?.hasRecording
                      ? formatDuration(selectedWord.audioDurationMs)
                      : i18n.detail.noRecording}
                </strong>
              </div>
              {pendingRecording ? (
                <span className="pending-pill">{i18n.detail.pendingSave}</span>
              ) : null}
            </div>

            {playbackUrl ? (
              <audio className="audio-player" controls src={playbackUrl} />
            ) : (
              <div className="audio-placeholder">{i18n.detail.audioPlaceholder}</div>
            )}

            <AudioRecorder
              i18n={i18n}
              hasExistingRecording={Boolean(selectedWord?.hasRecording || pendingRecording)}
              hasPendingRecording={Boolean(pendingRecording)}
              idleDurationMs={pendingRecording?.durationMs ?? selectedWord?.audioDurationMs ?? null}
              onDiscard={onDiscardRecording}
              onPreview={onPreviewRecording}
            />
          </div>

          <footer className="detail-actions">
            <div className="status-area" role="status">
              {error ? <span className="status error">{error}</span> : null}
              {message && !error ? (
                <span className="status ok">
                  <Check size={15} />
                  {message}
                </span>
              ) : null}
            </div>
            <button
              className="primary-button save-button"
              type="button"
              disabled={!canSave}
              onClick={onSave}
            >
              <Save size={17} />
              {isSaving ? i18n.detail.saving : i18n.detail.save}
            </button>
          </footer>
        </>
      )}
    </section>
  );
}
