import { readFileSync, readdirSync } from "node:fs";

const workflowsDir = ".github/workflows";
const imagePattern = /mcr\.microsoft\.com\/playwright:v([\d.]+)-/g;
const expectedVersion = JSON.parse(readFileSync("package.json", "utf8")).devDependencies[
  "@playwright/test"
];

const mismatches = readdirSync(workflowsDir)
  .filter((file) => file.endsWith(".yml") || file.endsWith(".yaml"))
  .flatMap((file) =>
    [...readFileSync(`${workflowsDir}/${file}`, "utf8").matchAll(imagePattern)]
      .filter(([, version]) => version !== expectedVersion)
      .map(([image]) => `${workflowsDir}/${file}: ${image}`),
  );

if (mismatches.length > 0) {
  console.error(
    `Playwright Docker images must match @playwright/test ${expectedVersion} from package.json:\n`,
  );
  console.error(mismatches.join("\n"));
  process.exit(1);
}
