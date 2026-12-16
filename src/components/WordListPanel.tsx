import { AlertCircle, Plus, Search, X } from "lucide-react";
import { useMemo } from "react";
import { filterWords } from "../../shared/vocabulary";
import { useListAudioPlayer } from "../hooks/useListAudioPlayer";
import { useWordListVirtualizer } from "../hooks/useWordListVirtualizer";
import { selectSelectedWordId, useAppStore } from "../store";
import { WordRow } from "./WordRow";

export function WordListPanel() {
  const i18n = useAppStore((s) => s.i18n);
  const allWords = useAppStore((s) => s.allWords);
  const query = useAppStore((s) => s.query);
  const activeTagId = useAppStore((s) => s.activeTagId);
  const isLoading = useAppStore((s) => s.isLoading);
  const libraryError = useAppStore((s) => s.libraryError);
  const selectedWordId = useAppStore(selectSelectedWordId);
  const setQuery = useAppStore((s) => s.setQuery);
  const clearFilters = useAppStore((s) => s.clearFilters);
  const startNewWord = useAppStore((s) => s.startNewWord);
  const openWord = useAppStore((s) => s.openWord);

  const { playingWordId, playWordRecording } = useListAudioPlayer();

  const words = useMemo(
    () => filterWords(allWords, { query, tagId: activeTagId }),
    [activeTagId, allWords, query],
  );
  const { scrollRef, virtualRows, totalSize, measureElement } = useWordListVirtualizer(words, {
    query,
    tagId: activeTagId,
  });
  const windowOffset = virtualRows[0]?.start ?? 0;

  return (
    <section className="word-column" aria-label={i18n.list.ariaLabel}>
      <header className="list-header">
        <div className="search-wrap">
          <Search size={17} />
          <input
            aria-label={i18n.list.searchLabel}
            placeholder={i18n.list.searchPlaceholder}
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
          {query ? (
            <button
              className="icon-button compact"
              type="button"
              aria-label={i18n.list.clearSearch}
              onClick={() => setQuery("")}
            >
              <X size={15} />
            </button>
          ) : null}
        </div>
        <button className="primary-button" type="button" onClick={startNewWord}>
          <Plus size={17} />
          {i18n.list.addWord}
        </button>
      </header>

      <div className="list-meta">
        <span>{isLoading ? i18n.list.loading : i18n.list.wordCount(words.length)}</span>
        {activeTagId || query ? (
          <button type="button" onClick={clearFilters}>
            {i18n.list.clearFilters}
          </button>
        ) : null}
      </div>

      {libraryError ? (
        <div className="list-error" role="alert">
          <AlertCircle size={15} />
          <span>{libraryError}</span>
        </div>
      ) : null}

      <div className="word-list" ref={scrollRef}>
        {words.length === 0 ? (
          <div className="empty-list">
            <p>{i18n.list.noMatches}</p>
            <button type="button" onClick={startNewWord}>
              {i18n.list.addFirstWord}
            </button>
          </div>
        ) : (
          <div className="word-list-track" style={{ height: totalSize, paddingTop: windowOffset }}>
            {virtualRows.map((virtualRow) => {
              const word = words[virtualRow.index];
              return (
                <div key={virtualRow.key} data-index={virtualRow.index} ref={measureElement}>
                  <WordRow
                    i18n={i18n}
                    word={word}
                    selected={selectedWordId === word.id}
                    playing={playingWordId === word.id}
                    onSelect={() => openWord(word.id)}
                    onPlay={() => void playWordRecording(word)}
                  />
                </div>
              );
            })}
          </div>
        )}
      </div>
    </section>
  );
}
