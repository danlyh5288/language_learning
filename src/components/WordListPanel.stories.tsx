import type { Meta, StoryObj } from "@storybook/react-vite";
import { withPanelFrame } from "../stories/decorators";
import { fixtureTags, fixtureWords } from "../stories/fixtures";
import { WordListPanel } from "./WordListPanel";

const library = { allWords: fixtureWords, tags: fixtureTags };

const meta = {
  title: "Layout/WordListPanel",
  component: WordListPanel,
  decorators: [withPanelFrame],
  parameters: { appState: library },
} satisfies Meta<typeof WordListPanel>;

export default meta;
type Story = StoryObj<typeof meta>;

export const AllWords: Story = {};

export const WithSelection: Story = {
  parameters: { appState: { ...library, editorTarget: { mode: "edit", wordId: "word-2" } } },
};

export const SearchQuery: Story = {
  parameters: { appState: { ...library, query: "侬" } },
};

export const FilteredByTag: Story = {
  parameters: { appState: { ...library, activeTagId: "tag-daily" } },
};

export const NoMatches: Story = {
  parameters: { appState: { ...library, query: "missing" } },
};

export const Loading: Story = {
  parameters: { appState: { allWords: [], tags: [], isLoading: true } },
};

export const LibraryError: Story = {
  parameters: { appState: { ...library, libraryError: "Could not read the local library." } },
};
