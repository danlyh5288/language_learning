import { useVirtualizer } from "@tanstack/react-virtual";
import { useCallback, useLayoutEffect, useRef } from "react";
import type { WordListFilters, WordRecord } from "../../shared/types";

export const ESTIMATED_WORD_ROW_HEIGHT = 74;
const WORD_ROW_OVERSCAN = 6;

export function useWordListVirtualizer(words: WordRecord[], { query, tagId }: WordListFilters) {
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const getItemKey = useCallback((index: number) => words[index].id, [words]);

  const virtualizer = useVirtualizer<HTMLDivElement, HTMLDivElement>({
    count: words.length,
    getScrollElement: () => scrollRef.current,
    estimateSize: () => ESTIMATED_WORD_ROW_HEIGHT,
    getItemKey,
    overscan: WORD_ROW_OVERSCAN,
  });

  useLayoutEffect(() => {
    virtualizer.scrollToOffset(0);
  }, [virtualizer, query, tagId]);

  return {
    scrollRef,
    virtualRows: virtualizer.getVirtualItems(),
    totalSize: virtualizer.getTotalSize(),
    measureElement: virtualizer.measureElement,
  };
}
