import { useCallback, useMemo, useState } from "react";
import type { TagRecord, WordRecord } from "../../shared/types";
import { filterWords } from "../../shared/vocabulary";
import { api } from "../api";
import type { I18nMessages } from "../i18n";
import { formatAppError } from "../utils/errors";

export function useVocabulary(i18n: I18nMessages, onError: (error: string | null) => void) {
  const [allWords, setAllWords] = useState<WordRecord[]>([]);
  const [tags, setTags] = useState<TagRecord[]>([]);
  const [query, setQuery] = useState("");
  const [activeTagId, setActiveTagId] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  const loadData = useCallback(async (): Promise<boolean> => {
    setIsLoading(true);
    try {
      const { words: nextWords, tags: nextTags } = await api.vocabulary.load();
      setTags(nextTags);
      setAllWords(nextWords);
      onError(null);
      return true;
    } catch (caught) {
      onError(formatAppError(caught, i18n));
      return false;
    } finally {
      setIsLoading(false);
    }
  }, [i18n, onError]);

  const words = useMemo(
    () => filterWords(allWords, { query, tagId: activeTagId }),
    [activeTagId, allWords, query],
  );
  const untaggedCount = useMemo(() => allWords.filter((word) => !word.tagId).length, [allWords]);

  const clearFilters = useCallback(() => {
    setActiveTagId(null);
    setQuery("");
  }, []);

  return {
    allWords,
    words,
    tags,
    untaggedCount,
    query,
    setQuery,
    activeTagId,
    setActiveTagId,
    clearFilters,
    isLoading,
    loadData,
  };
}
