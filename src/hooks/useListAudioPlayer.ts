import { useCallback, useEffect, useRef, useState } from "react";
import type { WordRecord } from "../../shared/types";
import { api } from "../api";
import type { I18nMessages } from "../i18n";
import { formatAppError } from "../utils/errors";

export function useListAudioPlayer(i18n: I18nMessages, onError: (error: string | null) => void) {
  const [playingWordId, setPlayingWordId] = useState<string | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  useEffect(
    () => () => {
      audioRef.current?.pause();
    },
    [],
  );

  const playWordRecording = useCallback(
    async (word: WordRecord) => {
      if (!word.hasRecording) return;
      try {
        audioRef.current?.pause();
        const url = await api.recordings.getPlaybackUrl(word.id);
        if (!url) return;
        const audio = new Audio(url);
        audioRef.current = audio;
        setPlayingWordId(word.id);
        audio.addEventListener("ended", () => setPlayingWordId(null), { once: true });
        audio.addEventListener("pause", () => setPlayingWordId(null), { once: true });
        await audio.play();
      } catch (caught) {
        setPlayingWordId(null);
        onError(formatAppError(caught, i18n));
      }
    },
    [i18n, onError],
  );

  return { playingWordId, playWordRecording };
}
