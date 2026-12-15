import { appendFileSync } from "node:fs";
import {
  APPROVAL_LABEL,
  BASELINE_DIR,
  REVIEW_CONTEXT,
  decideReviewStatus,
  isBaselinePath,
} from "./decide.mjs";

const MAX_LISTED_PR_FILES = 3000;
const env = process.env;
const repo = env.GITHUB_REPOSITORY;
const runUrl = `${env.GITHUB_SERVER_URL}/${repo}/actions/runs/${env.GITHUB_RUN_ID}`;

async function github(path, init = {}) {
  const response = await fetch(`${env.GITHUB_API_URL ?? "https://api.github.com"}${path}`, {
    ...init,
    headers: {
      Accept: "application/vnd.github+json",
      Authorization: `Bearer ${env.GH_TOKEN}`,
      "X-GitHub-Api-Version": "2022-11-28",
      ...init.headers,
    },
  });
  if (response.status === 404 && init.allowNotFound) return null;
  if (!response.ok) {
    throw new Error(
      `${init.method ?? "GET"} ${path} failed: ${response.status} ${await response.text()}`,
    );
  }
  return response.status === 204 ? null : response.json();
}

async function listChangedBaselines() {
  const changed = [];
  for (let page = 1; page <= MAX_LISTED_PR_FILES / 100; page += 1) {
    const files = await github(
      `/repos/${repo}/pulls/${env.PR_NUMBER}/files?per_page=100&page=${page}`,
    );
    changed.push(...files.filter(isBaselinePath).map((file) => file.filename));
    if (files.length < 100) return changed;
  }
  return [
    ...changed,
    `(more than ${MAX_LISTED_PR_FILES} files changed; treating baselines as changed)`,
  ];
}

async function readReviewStatus(sha) {
  if (!sha || /^0+$/.test(sha)) return null;
  const statuses = await github(`/repos/${repo}/commits/${sha}/statuses?per_page=100`, {
    allowNotFound: true,
  });
  return statuses?.find((status) => status.context === REVIEW_CONTEXT) ?? null;
}

async function readBaselineTree(sha) {
  if (!sha || /^0+$/.test(sha)) return null;
  const parent = BASELINE_DIR.split("/").slice(0, -1).join("/");
  const name = BASELINE_DIR.split("/").at(-1);
  const entries = await github(`/repos/${repo}/contents/${parent}?ref=${sha}`, {
    allowNotFound: true,
  });
  return entries?.find((entry) => entry.name === name && entry.type === "dir")?.sha ?? null;
}

function writeSummary(lines) {
  if (env.GITHUB_STEP_SUMMARY) appendFileSync(env.GITHUB_STEP_SUMMARY, `${lines.join("\n")}\n`);
  console.log(lines.join("\n"));
}

const changedBaselines = await listChangedBaselines();
const [headStatus, beforeStatus, headTree, beforeTree] = await Promise.all([
  readReviewStatus(env.HEAD_SHA),
  env.EVENT_ACTION === "synchronize" ? readReviewStatus(env.BEFORE_SHA) : null,
  readBaselineTree(env.HEAD_SHA),
  env.EVENT_ACTION === "synchronize" ? readBaselineTree(env.BEFORE_SHA) : null,
]);

const decision = decideReviewStatus({
  action: env.EVENT_ACTION,
  labelName: env.LABEL_NAME,
  actor: env.ACTOR,
  changedBaselineCount: changedBaselines.length,
  headStatus,
  beforeStatus,
  headTree,
  beforeTree,
});

if (decision.kind === "set") {
  await github(`/repos/${repo}/statuses/${env.HEAD_SHA}`, {
    method: "POST",
    body: JSON.stringify({
      state: decision.state,
      context: REVIEW_CONTEXT,
      description: decision.description.slice(0, 140),
      target_url: runUrl,
    }),
  });
}

if (decision.kind === "set" && decision.consumeLabel) {
  await github(
    `/repos/${repo}/issues/${env.PR_NUMBER}/labels/${encodeURIComponent(APPROVAL_LABEL)}`,
    { method: "DELETE", allowNotFound: true },
  );
}

writeSummary([
  "## Visual diff review",
  "",
  `Commit \`${env.HEAD_SHA}\`: ${decision.kind === "set" ? `**${decision.state}**, ${decision.description}` : `status unchanged (${decision.kind})`}.`,
  "",
  ...(changedBaselines.length > 0
    ? [
        `Baseline screenshots changed in this PR (${changedBaselines.length}):`,
        "",
        ...changedBaselines.map((file) => `- \`${file}\``),
        "",
        `Review each image in the PR's **Files changed** tab (2-up / swipe / onion skin), then add the \`${APPROVAL_LABEL}\` label. The label approves the current head commit and is removed automatically; a later push keeps the approval only if the baseline directory is byte-for-byte unchanged.`,
      ]
    : ["No baseline screenshots changed in this PR."]),
]);
