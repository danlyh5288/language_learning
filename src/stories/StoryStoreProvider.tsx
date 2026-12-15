import { useState, type ReactNode } from "react";
import { DEFAULT_LOCALE, isLocale, messages, type Locale } from "../i18n";
import { AppStoreProvider, createAppStore, type AppStoreState } from "../store";

export type StoryAppState = Partial<Omit<AppStoreState, "locale" | "i18n" | keyof AppStoreActions>>;

type AppStoreActions = {
  [
    Key in keyof AppStoreState as AppStoreState[Key] extends (...args: never[]) => unknown
      ? Key
      : never
  ]: AppStoreState[Key];
};

type StoryStoreProviderProps = {
  locale: Locale;
  appState: StoryAppState;
  children: ReactNode;
};

export function StoryStoreProvider({ locale, appState, children }: StoryStoreProviderProps) {
  const [store] = useState(() => {
    const seeded = createAppStore();
    seeded.setState({
      isLoading: false,
      ...appState,
      locale,
      i18n: messages[locale],
    });
    return seeded;
  });
  return <AppStoreProvider store={store}>{children}</AppStoreProvider>;
}

export function storyLocale(globals: Record<string, unknown>): Locale {
  return isLocale(globals.locale) ? globals.locale : DEFAULT_LOCALE;
}

export function storyMessages(globals: Record<string, unknown>) {
  return messages[storyLocale(globals)];
}
