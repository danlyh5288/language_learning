import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, userEvent, within } from "storybook/test";
import { withDetailFrame } from "../stories/decorators";
import { fixtureTags, fixtureWords } from "../stories/fixtures";
import { storyMessages } from "../stories/StoryStoreProvider";
import { WordDetailPanel } from "./WordDetailPanel";

const library = { allWords: fixtureWords, tags: fixtureTags };

const meta = {
  title: "Layout/WordDetailPanel",
  component: WordDetailPanel,
  decorators: [withDetailFrame],
  parameters: { appState: library },
} satisfies Meta<typeof WordDetailPanel>;

export default meta;
type Story = StoryObj<typeof meta>;

export const NothingSelected: Story = {};

export const EditingWordWithRecording: Story = {
  parameters: {
    appState: { ...library, editorTarget: { mode: "edit", wordId: "word-1" }, editorSessionId: 1 },
  },
};

export const LoadingRecording: Story = {
  args: {
    loadPlaybackUrl: () => new Promise<string | null>(() => undefined),
  },
  parameters: EditingWordWithRecording.parameters,
};

export const EditingUntaggedWord: Story = {
  parameters: {
    appState: { ...library, editorTarget: { mode: "edit", wordId: "word-5" }, editorSessionId: 1 },
  },
};

export const CreatingWord: Story = {
  parameters: { appState: { ...library, editorTarget: { mode: "create" }, editorSessionId: 1 } },
};

export const DuplicateWordWarning: Story = {
  parameters: CreatingWord.parameters,
  play: async ({ canvasElement, globals }) => {
    const { detail } = storyMessages(globals);
    const canvas = within(canvasElement);
    await userEvent.type(canvas.getByPlaceholderText(detail.wordPlaceholder), "辰光");
    await expect(await canvas.findByText(detail.duplicateWord("辰光"))).toBeVisible();
  },
};
