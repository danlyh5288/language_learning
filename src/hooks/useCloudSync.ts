import { useCallback, useEffect, useState } from "react";
import type { AuthState, CloudSyncStatus } from "../../shared/types";
import { api } from "../api";
import type { I18nMessages } from "../i18n";
import {
  cloudStatusFromAuthState,
  formatCloudActivationError,
  formatCloudError,
} from "../utils/errors";

export type AuthMode = "signIn" | "signUp";
export type CloudAction = "enable" | "disable" | "verify" | "refresh" | "signOut";

type CloudLifecycleCallbacks = {
  reloadLibrary: () => Promise<void>;
  resetSelection: () => void;
};

export function useCloudSync(i18n: I18nMessages) {
  const [cloudStatus, setCloudStatus] = useState<CloudSyncStatus | null>(null);
  const [authMode, setAuthMode] = useState<AuthMode | null>(null);
  const [isCloudBusy, setIsCloudBusy] = useState(false);
  const [cloudMessage, setCloudMessage] = useState<string | null>(null);
  const [cloudError, setCloudError] = useState<string | null>(null);

  const loadCloudStatus = useCallback(
    async (
      opts: { authState?: AuthState; showError?: boolean; assumeCloudEnabled?: boolean } = {},
    ) => {
      if (!api.cloudSync) return;
      try {
        const next = await api.cloudSync.getStatus();
        setCloudStatus(
          !next.user && opts.authState?.user
            ? cloudStatusFromAuthState(opts.authState, next, opts.assumeCloudEnabled)
            : next,
        );
        setCloudError(null);
      } catch (caught) {
        if (opts.authState) {
          setCloudStatus((cur) =>
            cloudStatusFromAuthState(opts.authState!, cur, opts.assumeCloudEnabled),
          );
        }
        if (opts.showError) setCloudError(formatCloudError(caught, i18n));
      }
    },
    [i18n],
  );

  const runCloudAction = useCallback(
    async (action: () => Promise<void>) => {
      setIsCloudBusy(true);
      setCloudError(null);
      setCloudMessage(null);
      try {
        await action();
      } catch (caught) {
        setCloudError(formatCloudError(caught, i18n));
      } finally {
        setIsCloudBusy(false);
      }
    },
    [i18n],
  );

  const activateCloudSyncAfterAuth = useCallback(
    async (authState: AuthState, successMessage: string, reloadLibrary: () => Promise<void>) => {
      if (!api.cloudSync || !authState.user) {
        await loadCloudStatus({ authState });
        return reloadLibrary();
      }
      setIsCloudBusy(true);
      setCloudError(null);
      try {
        await api.cloudSync.enable();
        setCloudStatus((cur) => cloudStatusFromAuthState(authState, cur, true));
        setCloudMessage(successMessage);
        await loadCloudStatus({ authState, assumeCloudEnabled: true });
        await reloadLibrary();
      } catch (caught) {
        const activationError = formatCloudActivationError(caught, i18n);
        setCloudMessage(i18n.cloudMessages.signedInLocalMode);
        await loadCloudStatus({ authState });
        await reloadLibrary();
        setCloudError(activationError);
      } finally {
        setIsCloudBusy(false);
      }
    },
    [i18n, loadCloudStatus],
  );

  const submitAuth = useCallback(
    async (
      mode: AuthMode,
      email: string,
      password: string,
      { reloadLibrary, resetSelection }: CloudLifecycleCallbacks,
    ) => {
      if (!api.auth || !email.trim() || password.length < 6) return;
      let authSucceeded = false;
      setIsCloudBusy(true);
      setCloudError(null);
      setCloudMessage(null);
      try {
        const authState = await api.auth[mode]({ email, password });
        authSucceeded = true;
        setCloudStatus((cur) => cloudStatusFromAuthState(authState, cur));
        setAuthMode(null);
        resetSelection();
        setCloudMessage(
          mode === "signIn"
            ? i18n.cloudMessages.signedInEnablingCloud
            : i18n.cloudMessages.signedUpEnablingCloud,
        );
        setIsCloudBusy(false);
        void activateCloudSyncAfterAuth(
          authState,
          mode === "signIn"
            ? i18n.cloudMessages.signedInCloudEnabled
            : i18n.cloudMessages.signedUpCloudEnabled,
          reloadLibrary,
        );
      } catch (caught) {
        setCloudError(formatCloudError(caught, i18n));
      } finally {
        if (!authSucceeded) setIsCloudBusy(false);
      }
    },
    [activateCloudSyncAfterAuth, i18n],
  );

  const handleAction = useCallback(
    (action: CloudAction, { reloadLibrary, resetSelection }: CloudLifecycleCallbacks) => {
      if (action === "verify" && api.auth) {
        void runCloudAction(async () => {
          await api.auth!.sendVerificationEmail();
          setCloudMessage(i18n.cloudMessages.verificationEmailSent);
          await loadCloudStatus({ showError: true });
        });
      } else if (action === "signOut" && api.auth) {
        void runCloudAction(async () => {
          await api.auth!.signOut();
          resetSelection();
          setCloudMessage(i18n.cloudMessages.signedOut);
          await reloadLibrary();
        });
      } else if (action === "enable" && api.cloudSync) {
        void runCloudAction(async () => {
          await api.cloudSync!.enable();
          resetSelection();
          setCloudMessage(i18n.cloudMessages.cloudEnabled);
          await reloadLibrary();
        });
      } else if (action === "disable" && api.cloudSync) {
        void runCloudAction(async () => {
          await api.cloudSync!.disable();
          resetSelection();
          setCloudMessage(i18n.cloudMessages.switchedLocal);
          await reloadLibrary();
        });
      } else if (action === "refresh" && api.cloudSync) {
        void runCloudAction(async () => {
          await api.cloudSync!.refresh();
          await reloadLibrary();
          setCloudMessage(i18n.cloudMessages.cloudRefreshed);
        });
      }
    },
    [i18n, loadCloudStatus, runCloudAction],
  );

  const openAuthModal = useCallback((mode: AuthMode) => {
    setAuthMode(mode);
    setCloudError(null);
    setCloudMessage(null);
  }, []);

  const closeAuthModal = useCallback(() => {
    if (!isCloudBusy) {
      setAuthMode(null);
      setCloudError(null);
    }
  }, [isCloudBusy]);

  return {
    cloudStatus,
    authMode,
    isCloudBusy,
    cloudMessage,
    cloudError,
    setCloudError,
    loadCloudStatus,
    openAuthModal,
    closeAuthModal,
    submitAuth,
    handleAction,
  };
}

export function useCloudSubscription({
  cloudStatus,
  i18n,
  onRemoteChange,
  onError,
}: {
  cloudStatus: CloudSyncStatus | null;
  i18n: I18nMessages;
  onRemoteChange: () => Promise<void>;
  onError: (error: string) => void;
}) {
  useEffect(() => {
    if (!cloudStatus?.isEnabled || !api.cloudSync?.subscribe) return;
    let unsubscribe: (() => void) | null = null;
    let cancelled = false;
    void api.cloudSync
      .subscribe(() => {
        void onRemoteChange();
      })
      .then((fn) => {
        if (cancelled) fn();
        else unsubscribe = fn;
      })
      .catch((caught) => onError(formatCloudError(caught, i18n)));
    return () => {
      cancelled = true;
      unsubscribe?.();
    };
  }, [cloudStatus?.isEnabled, cloudStatus?.user?.uid, i18n, onError, onRemoteChange]);
}
