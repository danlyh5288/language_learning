import { existsSync, readdirSync } from "node:fs";
import { join } from "node:path";

const resultsDir = "test-results/visual";
const runUrl = `${process.env.GITHUB_SERVER_URL}/${process.env.GITHUB_REPOSITORY}/actions/runs/${process.env.GITHUB_RUN_ID}`;

function collectScreenshots(suffix) {
  if (!existsSync(resultsDir)) return [];
  return readdirSync(resultsDir, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .flatMap((entry) => readdirSync(join(resultsDir, entry.name)))
    .filter((file) => file.endsWith(suffix))
    .map((file) => file.slice(0, -suffix.length))
    .sort();
}

const changed = collectScreenshots("-diff.png");
const expected = new Set(collectScreenshots("-expected.png"));
const added = collectScreenshots("-actual.png").filter(
  (story) => !expected.has(story) && !changed.includes(story),
);

const lines = [
  "## Visual regression: manual review required",
  "",
  "Storybook screenshots no longer match the committed baselines in `visual-tests/__screenshots__/`.",
  "",
];
if (changed.length > 0) {
  lines.push(
    `### Changed (${changed.length})`,
    "",
    ...changed.map((story) => `- \`${story}\``),
    "",
  );
}
if (changed.length === 0 && added.length === 0) {
  lines.push(
    "No screenshot differs from its baseline. The failure came from a story that errored or timed out, or from the orphaned-baseline check. See the `Compare Storybook screenshots with baselines` step log.",
    "",
  );
}
if (added.length > 0) {
  lines.push(
    `### Missing baseline (${added.length})`,
    "",
    ...added.map((story) => `- \`${story}\``),
    "",
  );
}
lines.push(
  "### How to review",
  "",
  `1. Download the \`visual-diff-report\` artifact from [this run](${runUrl}) and open \`playwright-report/index.html\`. Each failure shows expected / actual / diff with a slider.`,
  "2. If the change is a regression, fix the code and push again.",
  "3. If the change is intended, update the baselines: add the `update-visual-baselines` label to the PR, or run `npm run test:visual:update` locally and commit the PNGs.",
  "4. A reviewer inspects the PNG diffs in the PR's **Files changed** tab and adds the `visual-diff-approved` label.",
);

console.log(lines.join("\n"));
