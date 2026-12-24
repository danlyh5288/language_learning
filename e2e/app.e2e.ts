import { switchLocale } from "./actions";
import { expect, test } from "./fixtures";

test("starts with an empty local library from the built renderer", async ({ vault }) => {
  const { page } = vault;
  expect(page.url()).toMatch(/^file:\/\/.*\/dist\/index\.html$/);
  await expect(page.getByRole("heading", { name: "Pronunciation Vault" })).toBeVisible();
  await expect(page.locator(".brand p")).toHaveText("Local mode");
  await expect(page.getByText("0 words", { exact: true })).toBeVisible();
  await expect(page.getByText("No tags yet")).toBeVisible();
  await expect(page.getByRole("button", { name: "Add the first word" })).toBeVisible();
});

test("keeps the selected language after a restart", async ({ vault }) => {
  await switchLocale(vault.page, "中文");
  await expect(vault.page.getByRole("heading", { name: "发音词库" })).toBeVisible();
  await vault.restart();
  await expect(vault.page.getByRole("heading", { name: "发音词库" })).toBeVisible();
});

test("exposes only the typed vocabulary API to the renderer", async ({ vault }) => {
  const exposed = await vault.page.evaluate(() => ({
    require: typeof Reflect.get(globalThis, "require"),
    process: typeof Reflect.get(globalThis, "process"),
    api: Object.keys(window.vocabApi ?? {}).sort(),
  }));
  expect(exposed).toEqual({
    require: "undefined",
    process: "undefined",
    api: ["recordings", "tags", "vocabulary", "words"],
  });
});
