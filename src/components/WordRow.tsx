import { Play } from "lucide-react";
import type { WordRecord } from "../../shared/types";
import { formatDuration } from "../../shared/vocabulary";
import type { I18nMessages } from "../i18n";

type WordRowProps = {
  i18n: I18nMessages;
  word: WordRecord;
  selected: boolean;
  playing: boolean;
  onSelect: () => void;
  onPlay: () => void;
};

export function WordRow({ i18n, word, selected, playing, onSelect, onPlay }: WordRowProps) {
  return (
    <div
      className={`word-row ${selected ? "is-selected" : ""}`}
      role="button"
      tabIndex={0}
      onClick={onSelect}
      onKeyDown={(event) => {
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          onSelect();
        }
      }}
    >
      <button
        className={`play-button ${playing ? "is-playing" : ""}`}
        type="button"
        disabled={!word.hasRecording}
        aria-label={i18n.wordRow.play(word.text)}
        onClick={(event) => {
          event.stopPropagation();
          onPlay();
        }}
      >
        <Play size={15} fill="currentColor" />
      </button>
      <div className="word-row-main">
        <div className="word-row-title">
          <strong>{word.text}</strong>
          <span className="duration">
            {word.hasRecording ? formatDuration(word.audioDurationMs) : i18n.wordRow.noRecording}
          </span>
        </div>
        <p>{word.toneNote || i18n.wordRow.noNote}</p>
      </div>
      <span className="mini-tag" style={{ color: word.tagColor ?? "#64748b" }}>
        {word.tagName ?? i18n.wordRow.untagged}
      </span>
    </div>
  );
}
