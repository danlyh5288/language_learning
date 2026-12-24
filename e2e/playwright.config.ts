import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: ".",
  testMatch: "*.e2e.ts",
  outputDir: "../test-results/e2e",
  snapshotPathTemplate: "{testDir}/__screenshots__/{arg}{ext}",
  forbidOnly: Boolean(process.env.CI),
  retries: 0,
  workers: process.env.CI ? 1 : 4,
  reporter: [["list"], ["html", { outputFolder: "../playwright-report", open: "never" }]],
  expect: {
    toHaveScreenshot: { maxDiffPixels: 100, threshold: 0.1 },
  },
});
