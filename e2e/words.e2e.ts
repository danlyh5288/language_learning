import { addWord, wordRow } from "./actions";
import { expect, test } from "./fixtures";

test("keeps created and edited words after a restart", async ({ vault }) => {
  await addWord(vault.page, { text: "侬好", toneNote: "second syllable short" });
  await wordRow(vault.page, "侬好").click();
  await vault.page.getByPlaceholder("e.g. hello").fill("侬好呀");
  await vault.page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(vault.page.getByText("Saved", { exact: true })).toBeVisible();

  await vault.restart();

  await expect(vault.page.getByText("1 word", { exact: true })).toBeVisible();
  await expect(wordRow(vault.page, "侬好呀")).toContainText("second syllable short");
  await expect(wordRow(vault.page, "侬好")).toHaveCount(0);
});

test("deletes a word only after confirmation", async ({ vault }) => {
  const { page } = vault;
  await addWord(page, { text: "辰光" });

  page.once("dialog", (dialog) => void dialog.dismiss());
  await page.getByRole("button", { name: "Delete word" }).click();
  await expect(wordRow(page, "辰光")).toBeVisible();

  page.once("dialog", (dialog) => void dialog.accept());
  await page.getByRole("button", { name: "Delete word" }).click();
  await expect(wordRow(page, "辰光")).toHaveCount(0);

  await vault.restart();
  await expect(vault.page.getByText("0 words", { exact: true })).toBeVisible();
});

test("warns about duplicates and rejects blank words", async ({ vault }) => {
  const { page } = vault;
  await addWord(page, { text: "侬好" });
  await page.getByRole("button", { name: "Add word" }).click();
  const word = page.getByPlaceholder("e.g. hello");
  await word.fill("侬好");
  await expect(page.getByText("Duplicate word: 侬好")).toBeVisible();
  await word.fill("   ");
  await expect(page.getByRole("button", { name: "Save", exact: true })).toBeDisabled();
});
