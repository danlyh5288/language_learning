import { createContext, useContext, useState, type ReactNode } from "react";
import { useStore } from "zustand";
import { createStore, type StoreApi } from "zustand/vanilla";
import { createCloudSlice } from "./cloudSlice";
import { createLocaleSlice } from "./localeSlice";
import type { AppStoreState } from "./types";
import { createVocabularySlice } from "./vocabularySlice";

export type AppStore = StoreApi<AppStoreState>;

export function createAppStore(): AppStore {
  return createStore<AppStoreState>()((...args) => ({
    ...createLocaleSlice(...args),
    ...createVocabularySlice(...args),
    ...createCloudSlice(...args),
  }));
}

const AppStoreContext = createContext<AppStore | null>(null);

export function AppStoreProvider({
  children,
  store: providedStore,
}: {
  children: ReactNode;
  store?: AppStore;
}) {
  const [store] = useState(() => providedStore ?? createAppStore());
  return <AppStoreContext.Provider value={store}>{children}</AppStoreContext.Provider>;
}

export function useAppStoreApi(): AppStore {
  const store = useContext(AppStoreContext);
  if (!store) throw new Error("useAppStore must be used within AppStoreProvider");
  return store;
}

export function useAppStore<T>(selector: (state: AppStoreState) => T): T {
  return useStore(useAppStoreApi(), selector);
}
