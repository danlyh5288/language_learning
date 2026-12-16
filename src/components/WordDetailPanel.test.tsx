import { act, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { messages } from "../i18n";
import { AppStoreProvider, createAppStore, type AppStoreState } from "../store";
import { fixtureTags, fixtureWords } from "../stories/fixtures";
import { WordDetailPanel } from "./WordDetailPanel";

function createDeferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

function renderDetailPanel(
  state: Partial<AppStoreState>,
  loadPlaybackUrl?: (wordId: string) => Promise<string | null>,
) {
  const store = createAppStore();
  store.setState({
    isLoading: false,
    locale: "en",
    i18n: messages.en,
    allWords: fixtureWords,
    tags: fixtureTags,
    editorSessionId: 1,
    ...state,
  });
  const view = render(
    <AppStoreProvider store={store}>
      <WordDetailPanel loadPlaybackUrl={loadPlaybackUrl} />
    </AppStoreProvider>,
  );
  return { ...view, store };
}

describe("WordDetailPanel audio loading", () => {
  it("renders a skeleton instead of the empty placeholder while fetching an existing recording", async () => {
    const deferred = createDeferred<string | null>();
    const { container } = renderDetailPanel(
      { editorTarget: { mode: "edit", wordId: "word-1" } },
      () => deferred.promise,
    );

    const slot = container.querySelector(".audio-slot");
    expect(slot).toHaveAttribute("aria-busy", "true");
    expect(container.querySelector(".audio-skeleton")).toBeInTheDocument();
    expect(screen.queryByText(messages.en.detail.audioPlaceholder)).not.toBeInTheDocument();
    expect(container.querySelector("audio.audio-player")).not.toBeInTheDocument();

    await act(async () => {
      deferred.resolve("blob:recording-word-1");
      await deferred.promise;
    });

    expect(slot).not.toHaveAttribute("aria-busy");
    expect(container.querySelector(".audio-skeleton")).not.toBeInTheDocument();
    const audio = container.querySelector("audio.audio-player");
    expect(audio).toBeInTheDocument();
    expect(audio).toHaveAttribute("src", "blob:recording-word-1");
  });

  it("clears the skeleton and shows the placeholder if playback lookup fails", async () => {
    const deferred = createDeferred<string | null>();
    const { container } = renderDetailPanel(
      { editorTarget: { mode: "edit", wordId: "word-1" } },
      () => deferred.promise,
    );

    expect(container.querySelector(".audio-skeleton")).toBeInTheDocument();

    await act(async () => {
      deferred.reject(new Error("Audio load failed"));
      await deferred.promise.catch(() => undefined);
    });

    expect(container.querySelector(".audio-slot")).not.toHaveAttribute("aria-busy");
    expect(container.querySelector(".audio-skeleton")).not.toBeInTheDocument();
    expect(screen.getByText(messages.en.detail.audioPlaceholder)).toBeInTheDocument();
    expect(screen.getByText("Audio load failed")).toBeInTheDocument();
  });

  it("renders the empty placeholder immediately for words without a recording", () => {
    const { container } = renderDetailPanel({
      editorTarget: { mode: "edit", wordId: "word-5" },
    });

    expect(container.querySelector(".audio-slot")).not.toHaveAttribute("aria-busy");
    expect(container.querySelector(".audio-skeleton")).not.toBeInTheDocument();
    expect(screen.getByText(messages.en.detail.audioPlaceholder)).toBeInTheDocument();
  });

  it("renders the empty placeholder immediately when creating a new word", () => {
    const { container } = renderDetailPanel({
      editorTarget: { mode: "create" },
    });

    expect(container.querySelector(".audio-slot")).not.toHaveAttribute("aria-busy");
    expect(container.querySelector(".audio-skeleton")).not.toBeInTheDocument();
    expect(screen.getByText(messages.en.detail.audioPlaceholder)).toBeInTheDocument();
  });
});
