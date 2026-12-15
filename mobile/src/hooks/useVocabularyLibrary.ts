import { useCallback, useEffect, useState } from "react";
import type { TagRecord } from "../../../shared/types";
import type { MobileWordRecord, VocabularyRepositoryApi } from "../data/types";
import { errorMessage } from "../format";

type LibrarySnapshot = {
  settledFor: VocabularyRepositoryApi | null;
  words: MobileWordRecord[];
  tags: TagRecord[];
};

const emptySnapshot: LibrarySnapshot = { settledFor: null, words: [], tags: [] };

function isStaleLoadResult(current: LibrarySnapshot, loadedFrom: VocabularyRepositoryApi) {
  return current.settledFor !== null && current.settledFor !== loadedFrom;
}

export function useVocabularyLibrary(
  repository: VocabularyRepositoryApi,
  onError: (message: string | null) => void,
) {
  const [snapshot, setSnapshot] = useState<LibrarySnapshot>(emptySnapshot);
  const [isReloading, setIsReloading] = useState(false);

  const hasSettledForCurrentRepository = snapshot.settledFor === repository;
  const isLoading = isReloading || !hasSettledForCurrentRepository;

  const loadData = useCallback(async () => {
    setIsReloading(true);
    try {
      const { words, tags } = await repository.loadVocabulary();
      setSnapshot((current) =>
        isStaleLoadResult(current, repository) ? current : { settledFor: repository, words, tags },
      );
      onError(null);
    } catch (caught) {
      onError(errorMessage(caught));
    } finally {
      setIsReloading(false);
    }
  }, [repository, onError]);

  useEffect(() => {
    let cancelled = false;
    repository.loadVocabulary().then(
      ({ words, tags }) => {
        if (cancelled) return;
        setSnapshot({ settledFor: repository, words, tags });
        onError(null);
      },
      (caught) => {
        if (cancelled) return;
        setSnapshot((current) => ({ ...current, settledFor: repository }));
        onError(errorMessage(caught));
      },
    );
    return () => {
      cancelled = true;
    };
  }, [repository, onError]);

  useEffect(
    () =>
      repository.subscribe?.(() => {
        void loadData();
      }),
    [loadData, repository],
  );

  return { allWords: snapshot.words, tags: snapshot.tags, isLoading, loadData };
}
