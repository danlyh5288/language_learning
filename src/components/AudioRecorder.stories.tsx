import type { Meta, StoryObj } from "@storybook/react-vite";
import { fn } from "storybook/test";
import { withFrame } from "../stories/decorators";
import { storyMessages } from "../stories/StoryStoreProvider";
import { messages } from "../i18n";
import { AudioRecorder } from "./AudioRecorder";

const meta = {
  title: "Components/AudioRecorder",
  component: AudioRecorder,
  decorators: [withFrame({ width: 380 })],
  args: {
    i18n: messages.en,
    hasExistingRecording: false,
    hasPendingRecording: false,
    idleDurationMs: null,
    onPreview: fn(),
    onDiscard: fn(),
  },
  argTypes: { i18n: { table: { disable: true } } },
  render: (args, { globals }) => <AudioRecorder {...args} i18n={storyMessages(globals)} />,
} satisfies Meta<typeof AudioRecorder>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Empty: Story = {};

export const ExistingRecording: Story = {
  args: { hasExistingRecording: true, idleDurationMs: 2400 },
};

export const PendingRecording: Story = {
  args: { hasExistingRecording: true, hasPendingRecording: true, idleDurationMs: 4200 },
};
