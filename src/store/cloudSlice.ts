import type { AuthState } from "../../shared/types";
import { api } from "../api";
import {
  cloudStatusFromAuthState,
  formatCloudActivationError,
  formatCloudError,
} from "../utils/errors";
import type { AppSliceCreator, CloudSlice } from "./types";

export const createCloudSlice: AppSliceCreator<CloudSlice> = (set, get) => {
  async function runCloudAction(action: () => Promise<void>) {
    set({ isCloudBusy: true, cloudError: null, cloudMessage: null });
    try {
      await action();
    } catch (caught) {
      set({ cloudError: formatCloudError(caught, get().i18n) });
    } finally {
      set({ isCloudBusy: false });
    }
  }

  async function activateCloudSyncAfterAuth(authState: AuthState, successMessage: string) {
    if (!api.cloudSync || !authState.user) {
      await get().loadCloudStatus({ authState });
      return get().reloadLibrary();
    }
    set({ isCloudBusy: true, cloudError: null });
    try {
      await api.cloudSync.enable();
      set((state) => ({
        cloudStatus: cloudStatusFromAuthState(authState, state.cloudStatus, true),
        cloudMessage: successMessage,
      }));
      await get().loadCloudStatus({ authState, assumeCloudEnabled: true });
      await get().reloadLibrary();
    } catch (caught) {
      const i18n = get().i18n;
      const activationError = formatCloudActivationError(caught, i18n);
      set({ cloudMessage: i18n.cloudMessages.signedInLocalMode });
      await get().loadCloudStatus({ authState });
      await get().reloadLibrary();
      set({ cloudError: activationError });
    } finally {
      set({ isCloudBusy: false });
    }
  }

  return {
    cloudStatus: null,
    authMode: null,
    isMonitorOpen: false,
    isCloudBusy: false,
    cloudMessage: null,
    cloudError: null,

    setCloudError: (cloudError) => set({ cloudError }),

    loadCloudStatus: async (opts = {}) => {
      if (!api.cloudSync) return;
      try {
        const next = await api.cloudSync.getStatus();
        set({
          cloudStatus:
            !next.user && opts.authState?.user
              ? cloudStatusFromAuthState(opts.authState, next, opts.assumeCloudEnabled)
              : next,
          cloudError: null,
        });
      } catch (caught) {
        if (opts.authState) {
          set((state) => ({
            cloudStatus: cloudStatusFromAuthState(
              opts.authState!,
              state.cloudStatus,
              opts.assumeCloudEnabled,
            ),
          }));
        }
        if (opts.showError) {
          set({ cloudError: formatCloudError(caught, get().i18n) });
        }
      }
    },

    openAuthModal: (mode) => set({ authMode: mode, cloudError: null, cloudMessage: null }),

    closeAuthModal: () => {
      if (!get().isCloudBusy) {
        set({ authMode: null, cloudError: null });
      }
    },

    openMonitorModal: () => set({ isMonitorOpen: true }),
    closeMonitorModal: () => set({ isMonitorOpen: false }),

    submitAuth: async (email, password) => {
      const mode = get().authMode;
      if (!mode || !api.auth || !email.trim() || password.length < 6) return;

      let authSucceeded = false;
      set({ isCloudBusy: true, cloudError: null, cloudMessage: null });
      try {
        const authState = await api.auth[mode]({ email, password });
        authSucceeded = true;
        const i18n = get().i18n;
        set((state) => ({
          cloudStatus: cloudStatusFromAuthState(authState, state.cloudStatus),
          authMode: null,
          cloudMessage:
            mode === "signIn"
              ? i18n.cloudMessages.signedInEnablingCloud
              : i18n.cloudMessages.signedUpEnablingCloud,
          isCloudBusy: false,
        }));
        get().resetSelection();
        void activateCloudSyncAfterAuth(
          authState,
          mode === "signIn"
            ? i18n.cloudMessages.signedInCloudEnabled
            : i18n.cloudMessages.signedUpCloudEnabled,
        );
      } catch (caught) {
        set({ cloudError: formatCloudError(caught, get().i18n) });
      } finally {
        if (!authSucceeded) set({ isCloudBusy: false });
      }
    },

    handleCloudAction: (action) => {
      const i18n = get().i18n;
      if (action === "verify" && api.auth) {
        void runCloudAction(async () => {
          await api.auth!.sendVerificationEmail();
          set({ cloudMessage: i18n.cloudMessages.verificationEmailSent });
          await get().loadCloudStatus({ showError: true });
        });
      } else if (action === "signOut" && api.auth) {
        void runCloudAction(async () => {
          await api.auth!.signOut();
          get().resetSelection();
          set({ cloudMessage: i18n.cloudMessages.signedOut });
          await get().reloadLibrary();
        });
      } else if (action === "enable" && api.cloudSync) {
        void runCloudAction(async () => {
          await api.cloudSync!.enable();
          get().resetSelection();
          set({ cloudMessage: i18n.cloudMessages.cloudEnabled });
          await get().reloadLibrary();
        });
      } else if (action === "disable" && api.cloudSync) {
        void runCloudAction(async () => {
          await api.cloudSync!.disable();
          get().resetSelection();
          set({ cloudMessage: i18n.cloudMessages.switchedLocal });
          await get().reloadLibrary();
        });
      } else if (action === "refresh" && api.cloudSync) {
        void runCloudAction(async () => {
          await api.cloudSync!.refresh();
          await get().reloadLibrary();
          set({ cloudMessage: i18n.cloudMessages.cloudRefreshed });
        });
      }
    },
  };
};
