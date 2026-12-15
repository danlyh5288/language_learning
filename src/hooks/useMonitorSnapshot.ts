import { useCallback, useEffect, useState } from "react";
import type { MonitorSnapshot } from "../../shared/types";
import { api } from "../api";
import { useAppStoreApi } from "../store";
import { formatAppError } from "../utils/errors";

type MonitorApi = NonNullable<typeof api.monitor>;

export function useMonitorSnapshot() {
  const store = useAppStoreApi();
  const [snapshot, setSnapshot] = useState<MonitorSnapshot | null>(null);
  const [busy, setBusy] = useState(() => Boolean(api.monitor));
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(() =>
    api.monitor ? null : store.getState().i18n.cloudMessages.diagnosticsUnavailable,
  );

  const run = useCallback(
    async (unavailableMsg: string, action: (monitor: MonitorApi) => Promise<void>) => {
      if (!api.monitor) return setError(unavailableMsg);
      setBusy(true);
      setError(null);
      setMessage(null);
      try {
        await action(api.monitor);
      } catch (caught) {
        setError(formatAppError(caught, store.getState().i18n));
      } finally {
        setBusy(false);
      }
    },
    [store],
  );

  const refresh = useCallback(
    () =>
      run(store.getState().i18n.cloudMessages.diagnosticsUnavailable, async (monitor) => {
        setSnapshot(await monitor.getSnapshot());
        setMessage(store.getState().i18n.cloudMessages.diagnosticsRefreshed);
      }),
    [run, store],
  );

  const submit = useCallback(
    () =>
      run(store.getState().i18n.cloudMessages.diagnosticsSubmitUnavailable, async (monitor) => {
        const current = snapshot ?? (await monitor.getSnapshot());
        setSnapshot(current);
        const { cloudMessages } = store.getState().i18n;
        setMessage(
          (await monitor.submitSnapshot(current)).accepted
            ? cloudMessages.diagnosticsSubmitted
            : cloudMessages.diagnosticsSkipped,
        );
      }),
    [run, snapshot, store],
  );

  useEffect(() => {
    const monitor = api.monitor;
    if (!monitor) return;
    let cancelled = false;
    monitor
      .getSnapshot()
      .then(
        (next) => {
          if (cancelled) return;
          setSnapshot(next);
          setMessage(store.getState().i18n.cloudMessages.diagnosticsRefreshed);
        },
        (caught) => {
          if (!cancelled) setError(formatAppError(caught, store.getState().i18n));
        },
      )
      .finally(() => {
        if (!cancelled) setBusy(false);
      });
    return () => {
      cancelled = true;
    };
  }, [store]);

  return { snapshot, busy, message, error, refresh, submit };
}
