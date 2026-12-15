export const REVIEW_CONTEXT = "Visual diff review";
export const APPROVAL_LABEL = "visual-diff-approved";
export const BASELINE_DIR = "visual-tests/__screenshots__";

export function isBaselinePath(file) {
  return [file.filename, file.previous_filename].some((path) =>
    path?.startsWith(`${BASELINE_DIR}/`),
  );
}

export function decideReviewStatus({
  action,
  labelName,
  actor,
  changedBaselineCount,
  headStatus,
  beforeStatus,
  headTree,
  beforeTree,
}) {
  if (action === "labeled" && labelName !== APPROVAL_LABEL) return { kind: "ignore" };

  const consumeLabel = action === "labeled";

  if (changedBaselineCount === 0) {
    return {
      kind: "set",
      state: "success",
      description: "No baseline screenshot changes",
      consumeLabel,
    };
  }

  if (action === "labeled") {
    return {
      kind: "set",
      state: "success",
      description: `Approved by @${actor}`,
      consumeLabel,
    };
  }

  if (headStatus?.state === "success") return { kind: "keep" };

  const baselinesUnchangedSinceBefore = Boolean(headTree) && headTree === beforeTree;
  if (
    action === "synchronize" &&
    beforeStatus?.state === "success" &&
    baselinesUnchangedSinceBefore
  ) {
    return {
      kind: "set",
      state: "success",
      description: "Approval carried over: baselines unchanged since the approved commit",
      consumeLabel: false,
    };
  }

  return {
    kind: "set",
    state: "failure",
    description: `${changedBaselineCount} baseline screenshot(s) changed: review, then add ${APPROVAL_LABEL}`,
    consumeLabel: false,
  };
}
