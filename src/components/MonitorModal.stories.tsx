import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, screen } from "storybook/test";
import { MonitorModal } from "./MonitorModal";

const meta = {
  title: "Modals/MonitorModal",
  component: MonitorModal,
  parameters: { layout: "fullscreen", appState: { isMonitorOpen: true } },
} satisfies Meta<typeof MonitorModal>;

export default meta;
type Story = StoryObj<typeof meta>;

export const LocalSnapshot: Story = {
  play: async () => {
    await expect(await screen.findByText("Recording queue")).toBeVisible();
  },
};
