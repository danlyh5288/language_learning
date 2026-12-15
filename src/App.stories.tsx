import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, screen } from "storybook/test";
import App from "./App";
import { Sidebar } from "./components/Sidebar";
import { WordDetailPanel } from "./components/WordDetailPanel";
import { WordListPanel } from "./components/WordListPanel";
import { withViewportFrame } from "./stories/decorators";
import { fixtureTags, fixtureWords } from "./stories/fixtures";

function StudyWorkspace() {
  return (
    <main className="app-shell">
      <Sidebar />
      <WordListPanel />
      <WordDetailPanel />
    </main>
  );
}

const library = { allWords: fixtureWords, tags: fixtureTags };

const meta = {
  title: "Pages/StudyWorkspace",
  component: StudyWorkspace,
  decorators: [withViewportFrame],
  parameters: { layout: "fullscreen", appState: library },
} satisfies Meta<typeof StudyWorkspace>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Browsing: Story = {};

export const EditingWord: Story = {
  parameters: {
    appState: { ...library, editorTarget: { mode: "edit", wordId: "word-2" }, editorSessionId: 1 },
  },
};

export const CreatingWord: Story = {
  parameters: { appState: { ...library, editorTarget: { mode: "create" }, editorSessionId: 1 } },
};

export const EmptyLibrary: Story = { parameters: { appState: { allWords: [], tags: [] } } };

export const ChineseLocale: Story = {
  globals: { locale: "zh" },
  parameters: EditingWord.parameters,
};

export const BrowserPreviewApp: Story = {
  render: () => <App />,
  play: async () => {
    await expect(await screen.findByText("侬好")).toBeVisible();
  },
};
