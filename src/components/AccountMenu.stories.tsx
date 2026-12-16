import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, screen, userEvent, within } from "storybook/test";
import { withFrame } from "../stories/decorators";
import {
  fixtureAppVersion,
  fixtureUnverifiedUser,
  localCloudStatus,
  syncedCloudStatus,
} from "../stories/fixtures";
import { AccountMenu } from "./AccountMenu";

const meta = {
  title: "Components/AccountMenu",
  component: AccountMenu,
  decorators: [withFrame({ display: "flex", flexDirection: "column", width: 236, height: 560 })],
  args: { appVersion: fixtureAppVersion },
  parameters: { appState: { cloudStatus: localCloudStatus } },
} satisfies Meta<typeof AccountMenu>;

export default meta;
type Story = StoryObj<typeof meta>;

async function openMenu(canvasElement: HTMLElement) {
  await userEvent.click(within(canvasElement).getByRole("button"));
  await expect(await screen.findByRole("menu")).toBeVisible();
}

export const SignedOut: Story = {};

export const SignedOutOpen: Story = {
  play: ({ canvasElement }) => openMenu(canvasElement),
};

export const CloudSyncedOpen: Story = {
  parameters: { appState: { cloudStatus: syncedCloudStatus } },
  play: ({ canvasElement }) => openMenu(canvasElement),
};

export const UnverifiedEmailOpen: Story = {
  parameters: {
    appState: {
      cloudStatus: { ...localCloudStatus, user: fixtureUnverifiedUser, isEntitled: true },
    },
  },
  play: ({ canvasElement }) => openMenu(canvasElement),
};

export const PendingUploadsWithMessage: Story = {
  parameters: {
    appState: {
      cloudStatus: { ...syncedCloudStatus, pendingRecordingUploads: 3 },
      cloudMessage: "Cloud sync refreshed",
    },
  },
};

export const CloudError: Story = {
  parameters: {
    appState: {
      cloudStatus: syncedCloudStatus,
      cloudError: "Cloud sync failed. Check your connection.",
    },
  },
};
