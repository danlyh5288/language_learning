import { Plus, Search, X } from "lucide-react";
import type { WordRecord } from "../../shared/types";
import type { I18nMessages } from "../i18n";
import { WordRow } from "./WordRow";

type WordListPanelProps = {
  i18n: I18nMessages;
  words: WordRecord[];
  query: string;
  activeTagId: string | null;
  isLoading: boolean;
  selectedWordId: string | null;
  playingWordId: string | null;
  onQueryChange: (query: string) => void;
  onClearFilters: () => void;
  onCreateWord: () => void;
  onSelectWord: (word: WordRecord) => void;
  onPlayWord: (word: WordRecord) => void;
};

export function WordListPanel({
  i18n,
  words,
  query,
  activeTagId,
  isLoading,
  selectedWordId,
  playingWordId,
  onQueryChange,
  onClearFilters,
  onCreateWord,
  onSelectWord,
  onPlayWord,
}: WordListPanelProps) {
  return (
    <section className="word-column" aria-label={i18n.list.ariaLabel}>
      <header className="list-header">
        <div className="search-wrap">
          <Search size={17} />
          <input
            aria-label={i18n.list.searchLabel}
            placeholder={i18n.list.searchPlaceholder}
            value={query}
            onChange={(event) => onQueryChange(event.target.value)}
          />
          {query ? (
            <button
              className="icon-button compact"
              type="button"
              aria-label={i18n.list.clearSearch}
              onClick={() => onQueryChange("")}
            >
              <X size={15} />
            </button>
          ) : null}
        </div>
        <button className="primary-button" type="button" onClick={onCreateWord}>
          <Plus size={17} />
          {i18n.list.addWord}
        </button>
      </header>

      <div className="list-meta">
        <span>{isLoading ? i18n.list.loading : i18n.list.wordCount(words.length)}</span>
        {activeTagId || query ? (
          <button type="button" onClick={onClearFilters}>
            {i18n.list.clearFilters}
          </button>
        ) : null}
      </div>

      <div className="word-list">
        {words.length === 0 ? (
          <div className="empty-list">
            <p>{i18n.list.noMatches}</p>
            <button type="button" onClick={onCreateWord}>
              {i18n.list.addFirstWord}
            </button>
          </div>
        ) : (
          words.map((word) => (
            <WordRow
              i18n={i18n}
              key={word.id}
              word={word}
              selected={selectedWordId === word.id}
              playing={playingWordId === word.id}
              onSelect={() => onSelectWord(word)}
              onPlay={() => onPlayWord(word)}
            />
          ))
        )}
      </div>
    </section>
  );
}
