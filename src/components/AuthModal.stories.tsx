import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, screen, userEvent } from "storybook/test";
import { storyMessages } from "../stories/StoryStoreProvider";
import { AuthModal } from "./AuthModal";

const meta = {
  title: "Modals/AuthModal",
  component: AuthModal,
  parameters: { layout: "fullscreen", appState: { authMode: "signIn" } },
} satisfies Meta<typeof AuthModal>;

export default meta;
type Story = StoryObj<typeof meta>;

export const SignIn: Story = {};

export const SignUp: Story = { parameters: { appState: { authMode: "signUp" } } };

export const PasswordTooShort: Story = {
  play: async ({ globals }) => {
    const { auth } = storyMessages(globals);
    await userEvent.type(await screen.findByLabelText(auth.emailAria), "learner@example.com");
    await userEvent.type(screen.getByLabelText(auth.passwordAria), "abc");
    await expect(screen.getByText(auth.passwordTooShort)).toBeVisible();
  },
};

export const WithError: Story = {
  parameters: {
    appState: { authMode: "signIn", cloudError: "Incorrect email or password." },
  },
};

export const Submitting: Story = {
  parameters: { appState: { authMode: "signIn", isCloudBusy: true } },
};
