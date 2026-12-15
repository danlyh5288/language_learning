import type { Meta, StoryObj } from "@storybook/react-vite";
import { fn } from "storybook/test";
import { withFrame } from "../stories/decorators";
import { fixtureWordWithoutRecording, fixtureWordWithRecording } from "../stories/fixtures";
import { storyMessages } from "../stories/StoryStoreProvider";
import { messages } from "../i18n";
import { WordRow } from "./WordRow";

const meta = {
  title: "Components/WordRow",
  component: WordRow,
  decorators: [withFrame({ width: 520 })],
  args: {
    i18n: messages.en,
    word: fixtureWordWithRecording,
    selected: false,
    playing: false,
    onSelect: fn(),
    onPlay: fn(),
  },
  argTypes: { i18n: { table: { disable: true } } },
  render: (args, { globals }) => <WordRow {...args} i18n={storyMessages(globals)} />,
} satisfies Meta<typeof WordRow>;

export default meta;
type Story = StoryObj<typeof meta>;

export const WithRecording: Story = {};

export const Selected: Story = { args: { selected: true } };

export const Playing: Story = { args: { playing: true } };

export const WithoutRecordingOrNote: Story = { args: { word: fixtureWordWithoutRecording } };
