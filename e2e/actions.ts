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

export async function saveWord(page: Page) {
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByText("Saved", { exact: true })).toBeVisible();
}

export async function addWord(page: Page, input: { text: string; toneNote?: string }) {
  await page.getByRole("button", { name: "Add word" }).click();
  await page.getByPlaceholder("e.g. hello").fill(input.text);
  await page.getByLabel("Tone notes").fill(input.toneNote ?? "");
  await saveWord(page);
}

export type SeedWord = { text: string; toneNote?: string; tag?: string };

export async function seedLibrary(page: Page, words: SeedWord[]) {
  await page.evaluate(async (seeds) => {
    const api = window.vocabApi;
    if (!api) throw new Error("window.vocabApi is missing");
    for (const { text, toneNote = "", tag } of seeds) {
      const tagId = tag ? (await api.tags.create(tag)).id : null;
      await api.words.create({ text, toneNote, tagId });
      await new Promise((resolve) => setTimeout(resolve, 5));
    }
  }, words);
  await page.reload();
  await expect(page.locator(".word-row")).toHaveCount(words.length);
}

export async function recordClip(page: Page, buttonName: "Record" | "Record again") {
  await page.getByRole("button", { name: buttonName, exact: true }).click();
  const stopButton = page.getByRole("button", { name: "Stop", exact: true });
  await expect(stopButton).toBeVisible();
  await expect(page.locator(".recorder .timer")).toHaveText(/^0:0[1-9]$/);
  await stopButton.click();
  await expect(page.getByText(/^New recording 0:0[1-9]$/)).toBeVisible();
}

export async function deleteOpenWord(page: Page, answer: "accept" | "dismiss") {
  const answered = page.waitForEvent("dialog").then((dialog) => dialog[answer]());
  await page.getByRole("button", { name: "Delete word" }).click();
  await answered;
}
