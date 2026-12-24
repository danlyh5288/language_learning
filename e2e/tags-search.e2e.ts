import { seedLibrary, wordRow } from "./actions";
import { expect, test } from "./fixtures";

test("creates a tag while adding a word and keeps it after a restart", async ({ vault }) => {
  const { page } = vault;
  await page.getByRole("button", { name: "Add word" }).click();
  await page.getByPlaceholder("e.g. hello").fill("谢谢");
  await page.getByPlaceholder("e.g. Lesson 1").fill("问候");
  await page.getByRole("button", { name: "Create tag" }).click();
  await expect(page.getByRole("combobox", { name: "Tag" })).toHaveText("问候");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByText("Saved", { exact: true })).toBeVisible();

  await vault.restart();
  await expect(vault.page.locator(".tag-filter", { hasText: "问候" })).toContainText("1");
  await expect(wordRow(vault.page, "谢谢")).toContainText("问候");
});

test("filters by sidebar tag, text, note and #tag", async ({ vault }) => {
  const { page } = vault;
  await seedLibrary(page, [
    { text: "谢谢", tag: "问候" },
    { text: "弄堂", tag: "地点", toneNote: "falls at the end" },
    { text: "落雨" },
  ]);
  const search = page.getByLabel("Search words");
  const expectOnly = async (text: string) => {
    await expect(page.locator(".word-row")).toHaveCount(1);
    await expect(wordRow(page, text)).toBeVisible();
  };

  await page.locator(".tag-filter", { hasText: "问候" }).click();
  await expectOnly("谢谢");
  await page.locator(".filter-button", { hasText: "Untagged" }).click();
  await expectOnly("落雨");
  await page.getByRole("button", { name: "Clear filters" }).click();
  await expect(page.locator(".word-row")).toHaveCount(3);

  await search.fill("弄");
  await expectOnly("弄堂");
  await search.fill("FALLS");
  await expectOnly("弄堂");
  await search.fill("#问候");
  await expectOnly("谢谢");
  await search.fill("missing");
  await expect(page.getByText("No matching words")).toBeVisible();
});
