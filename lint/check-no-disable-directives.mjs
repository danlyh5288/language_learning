import { execFileSync } from "node:child_process";

const directivePattern = ["(oxlint|eslint)", "-(disable|enable)"].join("");
const lintedFiles = ["*.ts", "*.tsx", "*.js", "*.jsx", "*.mjs", "*.cjs", "*.mts", "*.cts"];

function findDirectives() {
  try {
    return execFileSync(
      "git",
      ["grep", "--untracked", "-nE", directivePattern, "--", ...lintedFiles],
      { encoding: "utf8" },
    ).trim();
  } catch (error) {
    if (error.status === 1) return "";
    throw error;
  }
}

const matches = findDirectives();
if (matches) {
  console.error("Lint disable/enable directives are not allowed:\n");
  console.error(matches);
  process.exit(1);
}
