import { createAudioPlayer } from "expo-audio";
import { useCallback, useEffect, useRef } from "react";

export function useRecordingPlayback() {
  const playerRef = useRef<ReturnType<typeof createAudioPlayer> | null>(null);

  useEffect(
    () => () => {
      playerRef.current?.release();
    },
    [],
  );

  return useCallback((uri: string) => {
    playerRef.current?.pause();
    playerRef.current?.release();
    const player = createAudioPlayer(uri);
    playerRef.current = player;
    player.seekTo(0);
    player.play();
  }, []);
}
