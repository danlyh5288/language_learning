import { expect, type Page } from "@playwright/test";

export async function switchLocale(page: Page, label: "EN" | "中文") {
  await page
    .getByRole("region", { name: /^(Account|账户)$/ })
    .getByRole("button")
    .click();
  await page.getByRole("menuitemradio", { name: label }).click();
}

export function wordRow(page: Page, text: string) {
  return page
    .locator(".word-row")
    .filter({ has: page.locator("strong").getByText(text, { exact: true }) });
}

export async function addWord(page: Page, input: { text: string; toneNote?: string }) {
  await page.getByRole("button", { name: "Add word" }).click();
  await page.getByPlaceholder("e.g. hello").fill(input.text);
  await page.getByLabel("Tone notes").fill(input.toneNote ?? "");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByText("Saved", { exact: true })).toBeVisible();
}
