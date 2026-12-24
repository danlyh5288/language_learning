import { seedLibrary, switchLocale, wordRow } from "./actions";
import type { Page, PageAssertionsToHaveScreenshotOptions } from "@playwright/test";
import { expect, test } from "./fixtures";

const library = [
  { text: "落雨" },
  { text: "弄堂", tag: "Places", toneNote: "The second syllable is lighter and falls." },
  { text: "侬好", tag: "Daily phrases", toneNote: "Keep the second syllable short." },
];

async function expectScreenshot(
  page: Page,
  name: string,
  options?: PageAssertionsToHaveScreenshotOptions,
) {
  await page.mouse.move(0, 0);
  await expect(page).toHaveScreenshot(name, options);
}

test.skip(!process.env.E2E_SCREENSHOTS, "Screenshots are compared in the CI Linux container only");

test.beforeEach(async ({ vault }) => {
  await vault.page.setViewportSize({ width: 1280, height: 800 });
  await expect
    .poll(() => vault.page.evaluate(() => [innerWidth, innerHeight, devicePixelRatio]))
    .toEqual([1280, 800, 1]);
});

test("empty library", async ({ vault }) => {
  await expect(vault.page.getByText("0 words", { exact: true })).toBeVisible();
  await expectScreenshot(vault.page, "empty-library.png");
});

test("word list", async ({ vault }) => {
  await seedLibrary(vault.page, library);
  await expectScreenshot(vault.page, "word-list.png");
});

test("edit word", async ({ vault }) => {
  await seedLibrary(vault.page, library);
  await wordRow(vault.page, "弄堂").click();
  await expect(vault.page.getByRole("heading", { name: "弄堂" })).toBeVisible();
  await expectScreenshot(vault.page, "edit-word.png");
});

test("account menu", async ({ vault }) => {
  const { page } = vault;
  await page.getByRole("region", { name: "Account" }).getByRole("button").click();
  await expect(page.getByRole("menu")).toBeVisible();
  await expectScreenshot(page, "account-menu.png", {
    mask: [page.locator(".account-menu-version")],
  });
});

test("chinese locale", async ({ vault }) => {
  await seedLibrary(vault.page, library);
  await switchLocale(vault.page, "中文");
  await expect(vault.page.getByRole("menu")).toHaveCount(0);
  await wordRow(vault.page, "弄堂").click();
  await expectScreenshot(vault.page, "chinese-locale.png");
});
