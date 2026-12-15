import type { Meta, StoryObj } from "@storybook/react-vite";
import { withFrame } from "../stories/decorators";
import { CloudFeedback } from "./CloudFeedback";

const meta = {
  title: "Components/CloudFeedback",
  component: CloudFeedback,
  decorators: [withFrame({ width: 320 })],
  args: { error: null, message: null },
} satisfies Meta<typeof CloudFeedback>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Message: Story = { args: { message: "Cloud sync enabled" } };

export const ErrorMessage: Story = { args: { error: "Network request failed. Try again." } };

export const ErrorWinsOverMessage: Story = {
  args: { error: "Email is not verified yet.", message: "Cloud sync enabled" },
};
