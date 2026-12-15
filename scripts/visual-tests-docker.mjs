import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const playwrightVersion = JSON.parse(
  readFileSync(new URL("../node_modules/@playwright/test/package.json", import.meta.url), "utf8"),
).version;
const image = `mcr.microsoft.com/playwright:v${playwrightVersion}-noble`;
const ciPlatform = "linux/arm64";
const repoRoot = fileURLToPath(new URL("..", import.meta.url));
const playwrightArgs = process.argv.slice(2);
const isUpdate = playwrightArgs.some((arg) => arg === "-u" || arg.startsWith("--update-snapshots"));

function run(command, args) {
  const result = spawnSync(command, args, { stdio: "inherit", cwd: repoRoot });
  if (result.status !== 0) process.exit(result.status ?? 1);
}

run("npm", ["run", "storybook:build"]);
run("docker", [
  "run",
  "--rm",
  "--ipc=host",
  `--platform=${ciPlatform}`,
  "--env=CI=1",
  `--env=VISUAL_PRUNE_ORPHANS=${isUpdate ? "1" : ""}`,
  `--volume=${repoRoot}:/work`,
  "--workdir=/work",
  image,
  "npx",
  "playwright",
  "test",
  "--config=visual-tests/playwright.config.ts",
  ...playwrightArgs,
]);
