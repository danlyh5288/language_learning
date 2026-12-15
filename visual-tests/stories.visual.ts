import { existsSync, readFileSync, readdirSync, rmSync } from "node:fs";
import { join } from "node:path";
import { expect, test, type Page } from "@playwright/test";

type StoryIndexEntry = { id: string; title: string; name: string; type: "story" | "docs" };
type StoryIndex = { entries: Record<string, StoryIndexEntry> };
type StoryRender = { id: string; phase?: string };
type StorybookWindow = { __STORYBOOK_PREVIEW__?: { storyRenders: StoryRender[] } };
type Clip = { x: number; y: number; width: number; height: number };
type ClipMargin = { top: number; right: number; bottom: number; left: number };

const FIXED_CLOCK = new Date("2026-01-15T09:30:00.000Z");
const storyIndexPath = join(__dirname, "..", "storybook-static", "index.json");
const screenshotsDir = join(__dirname, "__screenshots__");
const CONTENT_MARGIN: ClipMargin = { top: 24, right: 24, bottom: 64, left: 24 };

function readStories(): StoryIndexEntry[] {
  const index = JSON.parse(readFileSync(storyIndexPath, "utf8")) as StoryIndex;
  return Object.values(index.entries)
    .filter((entry) => entry.type === "story")
    .sort((left, right) => left.id.localeCompare(right.id));
}

function baselineFileName(story: StoryIndexEntry) {
  return `${story.id}.png`;
}

async function waitForStoryToFinish(page: Page, storyId: string) {
  await page.waitForFunction((id) => {
    const preview = (globalThis as StorybookWindow).__STORYBOOK_PREVIEW__;
    const finished = preview?.storyRenders.find((render) => render.id === id)?.phase === "finished";
    return finished || document.body.classList.contains("sb-show-errordisplay");
  }, storyId);
  await expect(page.locator("body")).not.toHaveClass(/sb-show-errordisplay/);
  await page.evaluate(() => document.fonts.ready);
}

async function measureContentClip(page: Page): Promise<Clip | undefined> {
  const clip = await page.evaluate((margin: ClipMargin) => {
    const storybookChrome = new Set(["storybook-root", "storybook-docs"]);
    const root = document.getElementById("storybook-root");
    const portals = [...document.body.children].filter(
      (element) =>
        !storybookChrome.has(element.id) && !["SCRIPT", "STYLE"].includes(element.tagName),
    );
    const rects = [...(root?.children ?? []), ...portals]
      .map((element) => element.getBoundingClientRect())
      .filter((rect) => rect.width > 0 && rect.height > 0);
    if (rects.length === 0) return null;

    const pageWidth = document.documentElement.scrollWidth;
    const pageHeight = document.documentElement.scrollHeight;
    const left = Math.max(
      0,
      Math.floor(Math.min(...rects.map((rect) => rect.left)) + scrollX - margin.left),
    );
    const top = Math.max(
      0,
      Math.floor(Math.min(...rects.map((rect) => rect.top)) + scrollY - margin.top),
    );
    const right = Math.min(
      pageWidth,
      Math.ceil(Math.max(...rects.map((rect) => rect.right)) + scrollX + margin.right),
    );
    const bottom = Math.min(
      pageHeight,
      Math.ceil(Math.max(...rects.map((rect) => rect.bottom)) + scrollY + margin.bottom),
    );
    return { x: left, y: top, width: right - left, height: bottom - top };
  }, CONTENT_MARGIN);
  return clip ?? undefined;
}

const stories = readStories();

for (const story of stories) {
  test(`${story.title} › ${story.name}`, async ({ page }) => {
    await page.clock.setFixedTime(FIXED_CLOCK);
    await page.goto(`/iframe.html?id=${story.id}&viewMode=story`);
    await waitForStoryToFinish(page, story.id);
    const clip = await measureContentClip(page);
    await expect(page).toHaveScreenshot(baselineFileName(story), { fullPage: true, clip });
  });
}

test("every baseline screenshot belongs to an existing story", () => {
  const expected = new Set(stories.map(baselineFileName));
  const baselines = existsSync(screenshotsDir) ? readdirSync(screenshotsDir) : [];
  const orphans = baselines.filter((file) => file.endsWith(".png") && !expected.has(file));
  if (process.env.VISUAL_PRUNE_ORPHANS) {
    for (const orphan of orphans) rmSync(join(screenshotsDir, orphan));
    return;
  }
  expect(orphans, "Run `npm run test:visual:update` to prune these baselines").toEqual([]);
});
