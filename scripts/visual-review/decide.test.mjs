import { describe, expect, it } from "vitest";
import { APPROVAL_LABEL, decideReviewStatus, isBaselinePath } from "./decide.mjs";

const changed = { changedBaselineCount: 2, actor: "reviewer" };

describe("decideReviewStatus", () => {
  it("ignores unrelated labels", () => {
    expect(decideReviewStatus({ ...changed, action: "labeled", labelName: "docs" })).toEqual({
      kind: "ignore",
    });
  });

  it("passes when no baseline changed", () => {
    expect(decideReviewStatus({ action: "opened", changedBaselineCount: 0 })).toMatchObject({
      kind: "set",
      state: "success",
    });
  });

  it("fails when baselines changed without approval", () => {
    expect(decideReviewStatus({ ...changed, action: "opened" })).toMatchObject({
      kind: "set",
      state: "failure",
      consumeLabel: false,
    });
  });

  it("approves the head commit and consumes the label", () => {
    expect(
      decideReviewStatus({ ...changed, action: "labeled", labelName: APPROVAL_LABEL }),
    ).toEqual({
      kind: "set",
      state: "success",
      description: "Approved by @reviewer",
      consumeLabel: true,
    });
  });

  it("keeps an existing approval on the same commit", () => {
    expect(
      decideReviewStatus({ ...changed, action: "reopened", headStatus: { state: "success" } }),
    ).toEqual({ kind: "keep" });
  });

  it("carries approval over a push that leaves baselines untouched", () => {
    expect(
      decideReviewStatus({
        ...changed,
        action: "synchronize",
        beforeStatus: { state: "success" },
        headTree: "tree-a",
        beforeTree: "tree-a",
      }),
    ).toMatchObject({ state: "success", consumeLabel: false });
  });

  it("requires a new review when a push changes baselines after approval", () => {
    expect(
      decideReviewStatus({
        ...changed,
        action: "synchronize",
        beforeStatus: { state: "success" },
        headTree: "tree-b",
        beforeTree: "tree-a",
      }),
    ).toMatchObject({ state: "failure" });
  });

  it("requires a new review when the previous commit was never evaluated", () => {
    expect(
      decideReviewStatus({
        ...changed,
        action: "synchronize",
        beforeStatus: null,
        headTree: "tree-a",
        beforeTree: "tree-a",
      }),
    ).toMatchObject({ state: "failure" });
  });
});

describe("isBaselinePath", () => {
  it("matches added, modified, and moved-away baselines", () => {
    expect(isBaselinePath({ filename: "visual-tests/__screenshots__/a.png" })).toBe(true);
    expect(
      isBaselinePath({
        filename: "elsewhere/a.png",
        previous_filename: "visual-tests/__screenshots__/a.png",
      }),
    ).toBe(true);
    expect(isBaselinePath({ filename: "src/App.tsx" })).toBe(false);
  });
});
