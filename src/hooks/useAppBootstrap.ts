import { useEffect } from "react";
import { api } from "../api";
import { useAppStore, useAppStoreApi } from "../store";
import { formatCloudError } from "../utils/errors";

export function useAppBootstrap() {
  const store = useAppStoreApi();
  const locale = useAppStore((s) => s.locale);
  const appName = useAppStore((s) => s.i18n.app.name);
  const isCloudEnabled = useAppStore((s) => s.cloudStatus?.isEnabled ?? false);
  const cloudUid = useAppStore((s) => s.cloudStatus?.user?.uid ?? null);

  useEffect(() => {
    document.title = appName;
    document.documentElement.lang = locale === "zh" ? "zh-CN" : "en";
  }, [appName, locale]);

  useEffect(() => {
    void store.getState().reloadLibrary();
  }, [store]);

  useEffect(() => {
    if (!isCloudEnabled || !api.cloudSync?.subscribe) return;
    let unsubscribe: (() => void) | null = null;
    let cancelled = false;

    void api.cloudSync
      .subscribe(() => {
        void store.getState().reloadLibrary();
      })
      .then((fn) => {
        if (cancelled) fn();
        else unsubscribe = fn;
      })
      .catch((caught) => {
        const { i18n, setCloudError } = store.getState();
        setCloudError(formatCloudError(caught, i18n));
      });

    return () => {
      cancelled = true;
      unsubscribe?.();
    };
  }, [cloudUid, isCloudEnabled, store]);
}
