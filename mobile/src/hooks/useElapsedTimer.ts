import { useCallback, useEffect, useRef, useState } from "react";

export function useElapsedTimer(isRunning: boolean, intervalMs = 160) {
  const [elapsedMs, setElapsedMs] = useState(0);
  const startedAtRef = useRef(0);

  useEffect(() => {
    if (!isRunning) return;
    const timer = setInterval(() => setElapsedMs(Date.now() - startedAtRef.current), intervalMs);
    return () => clearInterval(timer);
  }, [isRunning, intervalMs]);

  const restart = useCallback(() => {
    startedAtRef.current = Date.now();
    setElapsedMs(0);
  }, []);

  const readElapsed = useCallback(() => Math.max(0, Date.now() - startedAtRef.current), []);

  return { elapsedMs, setElapsedMs, restart, readElapsed };
}
