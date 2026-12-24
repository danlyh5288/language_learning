import type { Page } from "@playwright/test";

export async function switchLocale(page: Page, label: "EN" | "中文") {
  await page
    .getByRole("region", { name: /^(Account|账户)$/ })
    .getByRole("button")
    .click();
  await page.getByRole("menuitemradio", { name: label }).click();
}
