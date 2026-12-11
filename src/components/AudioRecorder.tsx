import { AlertCircle, Mic, RotateCcw, Square } from "lucide-react";
import { formatDuration } from "../../shared/vocabulary";
import { useAudioRecorder } from "../hooks/useAudioRecorder";
import type { I18nMessages } from "../i18n";

const LEVEL_BAR_COUNT = 22;

type AudioRecorderProps = {
  i18n: I18nMessages;
  hasExistingRecording: boolean;
  hasPendingRecording: boolean;
  idleDurationMs: number | null;
  onPreview: (blob: Blob, durationMs: number) => void;
  onDiscard: () => void;
};

export function AudioRecorder({
  i18n,
  hasExistingRecording,
  hasPendingRecording,
  idleDurationMs,
  onPreview,
  onDiscard,
}: AudioRecorderProps) {
  const { status, elapsedMs, level, recordingError, startRecording, stopRecording } =
    useAudioRecorder({ i18n, onPreview });

  const activeBars = Math.max(1, Math.round(level * LEVEL_BAR_COUNT));

  return (
    <div className="recorder">
      <div className="recorder-controls">
        {status !== "idle" ? (
          <button
            className="record-button is-recording"
            type="button"
            disabled={status === "processing"}
            onClick={stopRecording}
          >
            <Square size={16} fill="currentColor" />
            {status === "processing" ? i18n.recorder.processing : i18n.recorder.stop}
          </button>
        ) : (
          <button className="record-button" type="button" onClick={() => void startRecording()}>
            <Mic size={17} />
            {hasExistingRecording ? i18n.recorder.reRecord : i18n.recorder.record}
          </button>
        )}
        {hasPendingRecording && status !== "recording" ? (
          <button className="secondary-button" type="button" onClick={onDiscard}>
            <RotateCcw size={16} />
            {i18n.recorder.discard}
          </button>
        ) : null}
        <span className="timer">
          {formatDuration(status === "idle" ? idleDurationMs : elapsedMs)}
        </span>
      </div>
      <div
        className={`level-meter ${status === "recording" ? "is-live" : ""}`}
        aria-label={i18n.recorder.inputLevel}
      >
        {Array.from({ length: LEVEL_BAR_COUNT }, (_, index) => (
          <span
            key={index}
            className={status === "recording" && index < activeBars ? "is-active" : ""}
          />
        ))}
      </div>
      {recordingError ? (
        <div className="inline-warning">
          <AlertCircle size={16} />
          {recordingError}
        </div>
      ) : null}
    </div>
  );
}
