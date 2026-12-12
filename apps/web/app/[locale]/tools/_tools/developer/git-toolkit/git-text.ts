export const commitTypes = [
  "feat",
  "fix",
  "docs",
  "style",
  "refactor",
  "perf",
  "test",
  "build",
  "ci",
  "chore",
  "revert",
] as const;

export type CommitType = (typeof commitTypes)[number];

export interface CommitDraft {
  readonly body: string;
  readonly breaking: boolean;
  readonly breakingDescription: string;
  readonly description: string;
  readonly issues: string;
  readonly scope: string;
  readonly type: CommitType;
}

export function buildCommitMessage(draft: CommitDraft) {
  const scope = draft.scope.trim();
  const header = `${draft.type}${scope ? `(${scope})` : ""}${draft.breaking ? "!" : ""}: ${draft.description.trim()}`;
  const parts = [header];
  const body = draft.body.trim();
  if (body) parts.push(wrapText(body, 72));
  const footers: string[] = [];
  if (draft.breaking && draft.breakingDescription.trim()) {
    footers.push(`BREAKING CHANGE: ${draft.breakingDescription.trim()}`);
  }
  for (const issue of parseIssues(draft.issues)) footers.push(`Refs: ${issue}`);
  if (footers.length > 0) parts.push(footers.join("\n"));
  return parts.join("\n\n");
}

function parseIssues(text: string) {
  return text
    .split(/[\s,]+/u)
    .filter(Boolean)
    .map(function formatIssue(issue) {
      return /^\d+$/u.test(issue) ? `#${issue}` : issue;
    });
}

function wrapText(text: string, width: number) {
  return text
    .split("\n")
    .map(function wrapLine(line) {
      if (line.length <= width) return line;
      const indent = /^(\s*(?:[-*]|\d+\.)?\s*)/u.exec(line)?.[1] ?? "";
      const words = line.slice(indent.length).split(/\s+/u);
      const lines: string[] = [];
      let current = indent;
      for (const word of words) {
        if (current.trim() && current.length + 1 + word.length > width) {
          lines.push(current);
          current = " ".repeat(indent.length) + word;
        } else {
          current = current.trim() ? `${current} ${word}` : current + word;
        }
      }
      lines.push(current);
      return lines.join("\n");
    })
    .join("\n");
}

export type CommitIssue =
  | "missing-description"
  | "header-too-long"
  | "not-imperative"
  | "capitalized"
  | "trailing-period"
  | "invalid-scope";

const pastTenseVerbs =
  /^(added|fixed|updated|removed|changed|improved|refactored|renamed|deleted|created|implemented|moved|bumped|upgraded|merged)\b/iu;

const thirdPersonVerbs =
  /^(adds|fixes|updates|removes|changes|improves|refactors|renames|deletes|creates|implements|moves|bumps|upgrades|merges)\b/iu;

export function validateCommit(draft: CommitDraft) {
  const issues: CommitIssue[] = [];
  const description = draft.description.trim();
  const header = buildCommitMessage(draft).split("\n")[0] ?? "";
  if (!description) issues.push("missing-description");
  if (header.length > 72) issues.push("header-too-long");
  if (
    pastTenseVerbs.test(description) ||
    thirdPersonVerbs.test(description) ||
    /^\w+ing\b/iu.test(description)
  ) {
    issues.push("not-imperative");
  }
  if (/^\p{Lu}\p{Ll}/u.test(description)) issues.push("capitalized");
  if (description.endsWith(".")) issues.push("trailing-period");
  if (draft.scope.trim() && !/^[\w./-]+$/u.test(draft.scope.trim())) issues.push("invalid-scope");
  return { header, issues };
}

export const branchPrefixes = [
  "feat/",
  "fix/",
  "chore/",
  "docs/",
  "refactor/",
  "test/",
  "hotfix/",
  "release/",
  "",
] as const;

export interface BranchDraft {
  readonly description: string;
  readonly maxLength: number;
  readonly prefix: string;
  readonly separator: "-" | "_";
  readonly ticket: string;
}

export function buildBranchName({
  description,
  maxLength,
  prefix,
  separator,
  ticket,
}: BranchDraft) {
  const ticketPart = ticket
    .trim()
    .replaceAll(/[^\w-]+/gu, separator)
    .replaceAll(/^[-_]+|[-_]+$/gu, "");
  const words =
    description
      .normalize("NFKD")
      .replaceAll(/\p{M}/gu, "")
      .toLowerCase()
      .match(/[a-z\d]+/gu) ?? [];
  const head = `${prefix}${ticketPart}`;
  let name = head;
  for (const word of words) {
    const next = name === prefix || !name ? `${name}${word}` : `${name}${separator}${word}`;
    if (next.length > maxLength && name !== head) break;
    name = next;
  }
  return name.slice(0, Math.max(maxLength, head.length)).replace(/[-_./]+$/u, "");
}
