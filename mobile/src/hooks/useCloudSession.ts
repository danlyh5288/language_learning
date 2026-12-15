import { useCallback, useEffect, useState } from "react";
import type { CloudSyncStatus } from "../../../shared/types";
import type { FirebaseMobileSession } from "../data/firebaseMobileSession";
import { errorMessage } from "../format";

export function useCloudSession(session: FirebaseMobileSession) {
  const [isCloudEnabled, setIsCloudEnabled] = useState(false);
  const [cloudStatus, setCloudStatus] = useState<CloudSyncStatus | null>(null);
  const [cloudMessage, setCloudMessage] = useState<string | null>(null);
  const [cloudError, setCloudError] = useState<string | null>(null);
  const [isCloudBusy, setIsCloudBusy] = useState(false);

  const refreshCloudStatus = useCallback(
    async (enabledOverride?: boolean) => {
      setCloudStatus(await session.getStatus(enabledOverride ?? isCloudEnabled));
    },
    [session, isCloudEnabled],
  );

  useEffect(() => {
    let cancelled = false;
    session.getStatus(isCloudEnabled).then(
      (status) => {
        if (!cancelled) setCloudStatus(status);
      },
      (caught) => {
        if (!cancelled) setCloudError(errorMessage(caught));
      },
    );
    return () => {
      cancelled = true;
    };
  }, [session, isCloudEnabled]);

  async function runCloudAction(action: () => Promise<boolean | void>, successMessage?: string) {
    setIsCloudBusy(true);
    setCloudError(null);
    setCloudMessage(null);
    try {
      const next = await action();
      await refreshCloudStatus(typeof next === "boolean" ? next : undefined);
      if (successMessage) setCloudMessage(successMessage);
    } catch (caught) {
      setCloudError(errorMessage(caught));
    } finally {
      setIsCloudBusy(false);
    }
  }

  return {
    isCloudEnabled,
    setIsCloudEnabled,
    cloudStatus,
    cloudMessage,
    cloudError,
    isCloudBusy,
    runCloudAction,
  };
}
