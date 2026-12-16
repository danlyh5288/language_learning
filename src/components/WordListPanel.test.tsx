import { act, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import type { WordRecord } from "../../shared/types";
import { messages } from "../i18n";
import { AppStoreProvider, createAppStore, type AppStoreState } from "../store";
import { buildLargeFixtureLibrary } from "../stories/fixtures";
import { TEST_WORD_LIST_VIEWPORT_HEIGHT, TEST_WORD_ROW_HEIGHT } from "../test/wordListLayout";
import { WordListPanel } from "./WordListPanel";

const LIBRARY_SIZE = 1000;
const MAX_RENDERED_ROWS = Math.ceil(TEST_WORD_LIST_VIEWPORT_HEIGHT / TEST_WORD_ROW_HEIGHT) + 20;
const FIRST_WORD = "侬好 1";
const LAST_WORD = `落雨 ${LIBRARY_SIZE}`;

function renderWordList(allWords: WordRecord[], state: Partial<AppStoreState> = {}) {
  const store = createAppStore();
  store.setState({ isLoading: false, locale: "en", i18n: messages.en, allWords, ...state });
  const view = render(
    <AppStoreProvider store={store}>
      <WordListPanel />
    </AppStoreProvider>,
  );
  const list = screen.getByRole("region", { name: "Word list" });
  const scrollElement = view.container.querySelector<HTMLElement>(".word-list");
  if (!scrollElement) throw new Error("word list scroll element is missing");
  return { list, scrollElement, store };
}

function renderLargeLibrary(state: Partial<AppStoreState> = {}) {
  return renderWordList(buildLargeFixtureLibrary(LIBRARY_SIZE), state);
}

function renderedRowCount(scrollElement: HTMLElement) {
  return scrollElement.querySelectorAll("[data-index]").length;
}

async function scrollToBottom(scrollElement: HTMLElement) {
  const track = scrollElement.querySelector<HTMLElement>(".word-list-track");
  const trackHeight = Number.parseFloat(track?.style.height ?? "0");
  await act(async () => {
    scrollElement.scrollTo({ top: trackHeight - TEST_WORD_LIST_VIEWPORT_HEIGHT });
  });
  expect(scrollElement.scrollTop).toBeGreaterThan(0);
}

describe("WordListPanel virtualization", () => {
  it("renders only the rows near the visible window of a large library", () => {
    const { list, scrollElement } = renderLargeLibrary();

    expect(within(list).getByText(`${LIBRARY_SIZE} words`)).toBeInTheDocument();
    expect(within(list).getByText(FIRST_WORD)).toBeInTheDocument();
    expect(within(list).queryByText(LAST_WORD)).not.toBeInTheDocument();
    expect(renderedRowCount(scrollElement)).toBeGreaterThan(0);
    expect(renderedRowCount(scrollElement)).toBeLessThanOrEqual(MAX_RENDERED_ROWS);
    expect(scrollElement.querySelector<HTMLElement>(".word-list-track")?.style.height).toBe(
      `${LIBRARY_SIZE * TEST_WORD_ROW_HEIGHT}px`,
    );
  });

  it("swaps in the tail rows after scrolling to the end", async () => {
    const { list, scrollElement } = renderLargeLibrary();

    await scrollToBottom(scrollElement);

    expect(within(list).getByText(LAST_WORD)).toBeInTheDocument();
    expect(within(list).queryByText(FIRST_WORD)).not.toBeInTheDocument();
    expect(renderedRowCount(scrollElement)).toBeLessThanOrEqual(MAX_RENDERED_ROWS);
  });

  it("returns to the first results when the search changes after scrolling", async () => {
    const user = userEvent.setup();
    const { list, scrollElement } = renderLargeLibrary();
    await scrollToBottom(scrollElement);

    await user.type(within(list).getByLabelText("Search words"), "辰光");

    expect(await within(list).findByText("辰光 2")).toBeInTheDocument();
    expect(within(list).getByText("200 words")).toBeInTheDocument();
    expect(within(list).queryByText("辰光 997")).not.toBeInTheDocument();
    expect(scrollElement.scrollTop).toBe(0);
  });

  it("returns to the first results when the tag filter changes after scrolling", async () => {
    const { list, scrollElement, store } = renderLargeLibrary();
    await scrollToBottom(scrollElement);

    await act(async () => {
      store.getState().setActiveTagId("tag-place");
    });

    expect(await within(list).findByText("弄堂 3")).toBeInTheDocument();
    expect(within(list).queryByText("弄堂 998")).not.toBeInTheDocument();
    expect(scrollElement.scrollTop).toBe(0);
  });

  it("returns to the top of the library when filters are cleared after scrolling", async () => {
    const user = userEvent.setup();
    const { list, scrollElement } = renderLargeLibrary({ query: "辰光" });
    await scrollToBottom(scrollElement);
    expect(within(list).getByText("辰光 997")).toBeInTheDocument();

    await user.click(within(list).getByRole("button", { name: "Clear filters" }));

    expect(await within(list).findByText(FIRST_WORD)).toBeInTheDocument();
    expect(within(list).getByText(`${LIBRARY_SIZE} words`)).toBeInTheDocument();
    expect(scrollElement.scrollTop).toBe(0);
  });

  it("selects a row that was only mounted after scrolling", async () => {
    const user = userEvent.setup();
    const { list, scrollElement, store } = renderLargeLibrary();
    await scrollToBottom(scrollElement);

    await user.click(within(list).getByText(LAST_WORD));

    expect(store.getState().editorTarget).toEqual({
      mode: "edit",
      wordId: `bulk-word-${LIBRARY_SIZE}`,
    });
    expect(within(list).getByText(LAST_WORD).closest(".word-row")).toHaveClass("is-selected");
  });
});
