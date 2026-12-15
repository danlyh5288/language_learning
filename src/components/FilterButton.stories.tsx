import type { Meta, StoryObj } from "@storybook/react-vite";
import { ListMusic, Tag } from "lucide-react";
import { fn } from "storybook/test";
import { withFrame } from "../stories/decorators";
import { FilterButton } from "./FilterButton";

const meta = {
  title: "Components/FilterButton",
  component: FilterButton,
  decorators: [withFrame({ width: 208 })],
  args: {
    active: false,
    icon: <ListMusic size={16} />,
    label: "All",
    count: 12,
    onClick: fn(),
  },
} satisfies Meta<typeof FilterButton>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Inactive: Story = {};

export const Active: Story = { args: { active: true } };

export const TagFilter: Story = {
  args: {
    className: "tag-filter",
    icon: <span className="tag-dot" style={{ backgroundColor: "#7c3aed" }} />,
    label: "Places",
    count: 3,
  },
};

export const UntaggedActive: Story = {
  args: { active: true, icon: <Tag size={16} />, label: "Untagged", count: 0 },
};
