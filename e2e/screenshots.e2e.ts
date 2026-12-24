import { seedLibrary, switchLocale, wordRow } from "./actions";
import { expect, test } from "./fixtures";

const library = [
  { text: "落雨" },
  { text: "弄堂", tag: "Places", toneNote: "The second syllable is lighter and falls." },
  { text: "侬好", tag: "Daily phrases", toneNote: "Keep the second syllable short." },
];

test.skip(!process.env.E2E_SCREENSHOTS, "Screenshots are compared on the CI macOS runner only");

test.beforeEach(async ({ vault }) => {
  await vault.app.evaluate(({ BrowserWindow }) =>
    BrowserWindow.getAllWindows()[0].setContentSize(1280, 800),
  );
  await expect
    .poll(() => vault.page.evaluate(() => [innerWidth, innerHeight, devicePixelRatio]))
    .toEqual([1280, 800, 1]);
});

test("empty library", async ({ vault }) => {
  await expect(vault.page.getByText("0 words", { exact: true })).toBeVisible();
  await expect(vault.page).toHaveScreenshot("empty-library.png");
});

test("word list", async ({ vault }) => {
  await seedLibrary(vault.page, library);
  await expect(vault.page).toHaveScreenshot("word-list.png");
});

test("edit word", async ({ vault }) => {
  await seedLibrary(vault.page, library);
  await wordRow(vault.page, "弄堂").click();
  await expect(vault.page.getByRole("heading", { name: "弄堂" })).toBeVisible();
  await expect(vault.page).toHaveScreenshot("edit-word.png");
});

test("account menu", async ({ vault }) => {
  const { page } = vault;
  await page.getByRole("region", { name: "Account" }).getByRole("button").click();
  await expect(page.getByRole("menu")).toBeVisible();
  await expect(page).toHaveScreenshot("account-menu.png", {
    mask: [page.locator(".account-menu-version")],
  });
});

test("chinese locale", async ({ vault }) => {
  await seedLibrary(vault.page, library);
  await switchLocale(vault.page, "中文");
  await expect(vault.page.getByRole("menu")).toHaveCount(0);
  await wordRow(vault.page, "弄堂").click();
  await expect(vault.page).toHaveScreenshot("chinese-locale.png");
});
