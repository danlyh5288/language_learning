import { addWord, recordClip, saveWord, wordRow } from "./actions";
import { expect, test } from "./fixtures";

test("saves a recording that still plays after a restart", async ({ vault }) => {
  await addWord(vault.page, { text: "侬好" });
  await recordClip(vault.page, "Record");
  expect(vault.recordingFiles()).toEqual([]);
  await saveWord(vault.page);
  expect(vault.recordingFiles()).toHaveLength(1);

  await vault.restart();
  await wordRow(vault.page, "侬好").click();
  const audio = vault.page.locator("audio.audio-player");
  await expect(audio).toHaveAttribute("src", /^recording:\/\/local\//);
  await audio.evaluate((element: HTMLAudioElement) => element.play());
  await expect
    .poll(() => audio.evaluate((element: HTMLAudioElement) => element.currentTime))
    .toBeGreaterThan(0);
});

test("replaces the old recording file and removes it with the word", async ({ vault }) => {
  const { page } = vault;
  await addWord(page, { text: "辰光" });
  await recordClip(page, "Record");
  await saveWord(page);
  const [original] = vault.recordingFiles();

  await recordClip(page, "Record again");
  await saveWord(page);
  expect(vault.recordingFiles()).toHaveLength(1);
  expect(vault.recordingFiles()).not.toContain(original);

  page.once("dialog", (dialog) => void dialog.accept());
  await page.getByRole("button", { name: "Delete word" }).click();
  await expect(wordRow(page, "辰光")).toHaveCount(0);
  expect(vault.recordingFiles()).toEqual([]);
});

test("keeps the saved recording when a new take is discarded", async ({ vault }) => {
  const { page } = vault;
  await addWord(page, { text: "弄堂" });
  await recordClip(page, "Record");
  await saveWord(page);
  const saved = vault.recordingFiles();

  await recordClip(page, "Record again");
  await page.getByRole("button", { name: "Discard" }).click();
  await expect(page.getByText("Pending save", { exact: true })).toHaveCount(0);
  await expect(page.locator("audio.audio-player")).toHaveAttribute("src", /^recording:/);
  expect(vault.recordingFiles()).toEqual(saved);
});
