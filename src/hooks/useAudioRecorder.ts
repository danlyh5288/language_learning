import { useCallback, useEffect, useRef, useState } from "react";
import type { I18nMessages } from "../i18n";
import { formatAppError } from "../utils/errors";

const PREFERRED_AUDIO_MIME_TYPES = [
  "audio/webm;codecs=opus",
  "audio/webm",
  "audio/ogg;codecs=opus",
  "audio/mp4",
] as const;

export type RecorderStatus = "idle" | "recording" | "processing";

export function useAudioRecorder({
  i18n,
  onPreview,
}: {
  i18n: I18nMessages;
  onPreview: (blob: Blob, durationMs: number) => void;
}) {
  const [status, setStatus] = useState<RecorderStatus>("idle");
  const [elapsedMs, setElapsedMs] = useState(0);
  const [level, setLevel] = useState(0);
  const [recordingError, setRecordingError] = useState<string | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const contextRef = useRef<AudioContext | null>(null);
  const animationRef = useRef<number | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const startedAtRef = useRef(0);

  const cleanupMedia = useCallback(() => {
    if (animationRef.current !== null) cancelAnimationFrame(animationRef.current);
    animationRef.current = null;
    setLevel(0);
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
    void contextRef.current?.close();
    contextRef.current = null;
  }, []);

  useEffect(
    () => () => {
      if (recorderRef.current?.state === "recording") recorderRef.current.stop();
      cleanupMedia();
    },
    [cleanupMedia],
  );

  const startRecording = useCallback(async () => {
    setRecordingError(null);
    setElapsedMs(0);
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") {
      return setRecordingError(i18n.recorder.unsupported);
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mimeType = PREFERRED_AUDIO_MIME_TYPES.find((candidate) =>
        MediaRecorder.isTypeSupported(candidate),
      );
      const recorder = new MediaRecorder(stream, mimeType ? { mimeType } : undefined);
      const audioContext = new AudioContext();
      const analyser = audioContext.createAnalyser();
      analyser.fftSize = 1024;
      audioContext.createMediaStreamSource(stream).connect(analyser);
      const samples = new Uint8Array(analyser.fftSize);

      streamRef.current = stream;
      contextRef.current = audioContext;
      recorderRef.current = recorder;
      chunksRef.current = [];
      startedAtRef.current = performance.now();

      recorder.addEventListener("dataavailable", (event) => {
        if (event.data.size > 0) chunksRef.current.push(event.data);
      });
      recorder.addEventListener("stop", () => {
        const durationMs = performance.now() - startedAtRef.current;
        const blob = new Blob(chunksRef.current, {
          type: recorder.mimeType || mimeType || "audio/webm",
        });
        cleanupMedia();
        setElapsedMs(durationMs);
        setStatus("idle");
        if (blob.size > 0) onPreview(blob, durationMs);
        else setRecordingError(i18n.recorder.empty);
      });

      const tick = () => {
        analyser.getByteTimeDomainData(samples);
        let sum = 0;
        for (const sample of samples) {
          const normalized = (sample - 128) / 128;
          sum += normalized * normalized;
        }
        setLevel(Math.min(1, Math.sqrt(sum / samples.length) * 3.2));
        setElapsedMs(performance.now() - startedAtRef.current);
        animationRef.current = requestAnimationFrame(tick);
      };

      recorder.start();
      setStatus("recording");
      tick();
    } catch (caught) {
      cleanupMedia();
      setStatus("idle");
      setRecordingError(formatAppError(caught, i18n));
    }
  }, [cleanupMedia, i18n, onPreview]);

  const stopRecording = useCallback(() => {
    if (recorderRef.current?.state === "recording") {
      setStatus("processing");
      recorderRef.current.stop();
    }
  }, []);

  return {
    status,
    elapsedMs,
    level,
    recordingError,
    startRecording,
    stopRecording,
  };
}
