import type { AuthState, CloudSyncStatus } from "../../shared/types";
import { createLocalCloudStatus, errorCode } from "../../shared/vocabulary";
import type { I18nMessages } from "../i18n";

export function cloudStatusFromAuthState(
  authState: AuthState,
  current: CloudSyncStatus | null,
  assumeCloudEnabled = false,
): CloudSyncStatus {
  if (!authState.user) return createLocalCloudStatus(navigator.onLine);
  const sameUser = current?.user?.uid === authState.user.uid;
  const isEnabled = sameUser ? current.isEnabled || assumeCloudEnabled : assumeCloudEnabled;
  return {
    mode: isEnabled ? "cloud" : "local",
    user: authState.user,
    isEntitled: true,
    isEnabled,
    isOnline: navigator.onLine,
    isSyncing: false,
    pendingRecordingUploads: sameUser ? current.pendingRecordingUploads : 0,
    lastSyncError: null,
  };
}

export function isFirestoreOfflineError(caught: unknown): boolean {
  if (typeof caught !== "object" || caught === null) return false;
  if (errorCode(caught) === "unavailable") return true;
  return (
    caught instanceof Error
      ? caught.message
      : String((caught as { message?: unknown }).message ?? "")
  ).includes("client is offline");
}

export function formatAppError(caught: unknown, i18n: I18nMessages): string {
  if (caught instanceof DOMException && caught.name === "NotAllowedError") {
    return i18n.recorder.microphonePermissionDenied;
  }
  if (isFirestoreOfflineError(caught)) return i18n.errors.firestoreOffline;
  if (caught instanceof Error) {
    return i18n.errors.messageOverrides[caught.message] ?? caught.message;
  }
  return i18n.errors.genericFailure;
}

export function formatCloudError(caught: unknown, i18n: I18nMessages): string {
  const byCode: Record<string, string> = {
    "auth/email-already-in-use": i18n.errors.authEmailAlreadyInUse,
    "auth/invalid-email": i18n.errors.authInvalidEmail,
    "auth/invalid-credential": i18n.errors.authInvalidCredential,
    "auth/user-not-found": i18n.errors.authInvalidCredential,
    "auth/wrong-password": i18n.errors.authInvalidCredential,
    "auth/weak-password": i18n.errors.authWeakPassword,
    "auth/too-many-requests": i18n.errors.authTooManyRequests,
    "auth/network-request-failed": i18n.errors.authNetworkFailed,
    "auth/requires-recent-login": i18n.errors.authRequiresRecentLogin,
  };
  const code = errorCode(caught);
  return (code && byCode[code]) || formatAppError(caught, i18n);
}

export function formatCloudActivationError(caught: unknown, i18n: I18nMessages): string {
  const code = errorCode(caught);
  if (isFirestoreOfflineError(caught) || code === "not-found" || code === "failed-precondition") {
    return i18n.errors.cloudActivationUnavailable;
  }
  if (code === "permission-denied") return i18n.errors.cloudActivationPermission;
  return i18n.errors.cloudActivationGeneric(formatAppError(caught, i18n));
}
