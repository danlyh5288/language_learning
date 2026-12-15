import type { Meta, StoryObj } from "@storybook/react-vite";
import { UNTAGGED_FILTER_ID } from "../../shared/types";
import { withSidebarFrame } from "../stories/decorators";
import { fixtureTags, fixtureWords, syncedCloudStatus } from "../stories/fixtures";
import { Sidebar } from "./Sidebar";

const meta = {
  title: "Layout/Sidebar",
  component: Sidebar,
  decorators: [withSidebarFrame],
  parameters: { appState: { allWords: fixtureWords, tags: fixtureTags } },
} satisfies Meta<typeof Sidebar>;

export default meta;
type Story = StoryObj<typeof meta>;

export const AllWords: Story = {};

export const TagSelected: Story = {
  parameters: { appState: { allWords: fixtureWords, tags: fixtureTags, activeTagId: "tag-place" } },
};

export const UntaggedSelected: Story = {
  parameters: {
    appState: { allWords: fixtureWords, tags: fixtureTags, activeTagId: UNTAGGED_FILTER_ID },
  },
};

export const NoTags: Story = { parameters: { appState: { allWords: [], tags: [] } } };

export const CloudMode: Story = {
  parameters: {
    appState: { allWords: fixtureWords, tags: fixtureTags, cloudStatus: syncedCloudStatus },
  },
};
