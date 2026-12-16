import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { messages, type Locale } from "../i18n";
import { AppStoreProvider, createAppStore } from "../store";
import { localCloudStatus } from "../stories/fixtures";
import { APP_VERSION, formatAppVersion } from "../utils/appVersion";
import { AccountMenu } from "./AccountMenu";

function renderAccountMenu(locale: Locale = "en", appVersion?: string) {
  const store = createAppStore();
  store.setState({
    isLoading: false,
    locale,
    i18n: messages[locale],
    cloudStatus: localCloudStatus,
  });
  return render(
    <AppStoreProvider store={store}>
      <AccountMenu appVersion={appVersion} />
    </AppStoreProvider>,
  );
}

describe("AccountMenu version display", () => {
  it("shows the app version in the opened menu", async () => {
    const user = userEvent.setup();
    renderAccountMenu("en");

    await user.click(screen.getByRole("button"));
    const menu = await screen.findByRole("menu");

    expect(within(menu).getByText("Version")).toBeInTheDocument();
    expect(within(menu).getByText(formatAppVersion(APP_VERSION))).toBeInTheDocument();
  });

  it("shows localized version label in Chinese and avoids duplicating the v prefix", async () => {
    const user = userEvent.setup();
    renderAccountMenu("zh", "v1.2.3");

    await user.click(screen.getByRole("button"));
    const menu = await screen.findByRole("menu");

    expect(within(menu).getByText("版本")).toBeInTheDocument();
    expect(within(menu).getByText("v1.2.3")).toBeInTheDocument();
  });
});
