import { describe, expect, it } from "vitest";

import { buildBranchName, buildCommitMessage, validateCommit, type CommitDraft } from "./git-text";
import { buildGitignore } from "./gitignore-templates";

function isPatternLine(line: string) {
  return /^[^#]/.test(line);
}

describe("buildGitignore", function () {
  it("keeps the first occurrence of each pattern across templates", function () {
    const output = buildGitignore(["node", "react", "macos"], "node_modules/\n# note\nsecrets/\n");
    const lines = output.split("\n").filter(isPatternLine);
    expect(new Set(lines).size).toBe(lines.length);
    expect(output.match(/^node_modules\/$/gm)).toHaveLength(1);
    expect(output).toContain("# React\n.env.local");
    expect(output).toContain("# Custom\nsecrets/");
  });

  it("returns nothing without templates or lines", function () {
    expect(buildGitignore([], "  \n")).toBe("");
  });
});

const baseCommit: CommitDraft = {
  body: "",
  breaking: false,
  breakingDescription: "",
  description: "add login form",
  issues: "",
  scope: "auth",
  type: "feat",
};

describe("conventional commits", function () {
  it("writes the header, body, and footers", function () {
    expect(
      buildCommitMessage({
        ...baseCommit,
        breaking: true,
        breakingDescription: "sessions now expire after an hour",
        issues: "42, ABC-7",
        body: "Explain why.",
      }),
    ).toBe(
      "feat(auth)!: add login form\n\nExplain why.\n\nBREAKING CHANGE: sessions now expire after an hour\nRefs: #42\nRefs: ABC-7",
    );
  });

  it("flags style problems", function () {
    expect(validateCommit(baseCommit).issues).toEqual([]);
    expect(validateCommit({ ...baseCommit, description: "Added login." }).issues).toEqual([
      "not-imperative",
      "capitalized",
      "trailing-period",
    ]);
    expect(validateCommit({ ...baseCommit, description: "x".repeat(80) }).issues).toContain(
      "header-too-long",
    );
  });
});

describe("buildBranchName", function () {
  it("slugs the description after the prefix and ticket", function () {
    expect(
      buildBranchName({
        description: "Add OAuth login — café edition!",
        maxLength: 60,
        prefix: "feat/",
        separator: "-",
        ticket: "ABC-123",
      }),
    ).toBe("feat/ABC-123-add-oauth-login-cafe-edition");
  });

  it("trims at a word boundary", function () {
    expect(
      buildBranchName({
        description: "make the checkout flow faster for everyone",
        maxLength: 24,
        prefix: "fix/",
        separator: "-",
        ticket: "",
      }),
    ).toBe("fix/make-the-checkout");
  });
});
