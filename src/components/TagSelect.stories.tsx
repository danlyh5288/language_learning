import type { Meta, StoryObj } from "@storybook/react-vite";
import { fn } from "storybook/test";
import { withFrame } from "../stories/decorators";
import { fixtureTags } from "../stories/fixtures";
import { storyMessages } from "../stories/StoryStoreProvider";
import { messages } from "../i18n";
import { TagSelect } from "./TagSelect";

const meta = {
  title: "Components/TagSelect",
  component: TagSelect,
  decorators: [withFrame({ width: 200 })],
  args: { i18n: messages.en, value: null, tags: fixtureTags, onChange: fn() },
  argTypes: { i18n: { table: { disable: true } } },
  render: (args, { globals }) => <TagSelect {...args} i18n={storyMessages(globals)} />,
} satisfies Meta<typeof TagSelect>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Untagged: Story = {};

export const WithTag: Story = { args: { value: "tag-lesson-1" } };
