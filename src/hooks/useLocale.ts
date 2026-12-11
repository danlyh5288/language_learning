import { useCallback, useEffect, useState } from "react";
import { type Locale, messages, readStoredLocale, writeStoredLocale } from "../i18n";

export function useLocale() {
  const [locale, setLocaleState] = useState<Locale>(readStoredLocale);
  const i18n = messages[locale];

  useEffect(() => {
    document.title = i18n.app.name;
    document.documentElement.lang = locale === "zh" ? "zh-CN" : "en";
  }, [i18n.app.name, locale]);

  const setLocale = useCallback((next: Locale) => {
    setLocaleState(next);
    writeStoredLocale(next);
  }, []);

  return { locale, i18n, setLocale };
}
