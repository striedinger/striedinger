"use client";
import type * as React from "react";

import { CheckCircleIcon } from "@workspace/icons/check-circle-icon";
import { Text } from "@workspace/ui/components/text";
import { useState } from "react";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { GitToolkitMessageKey } from "./git-toolkit-messages";

import { IosListSection } from "../../../../../../components/ios/ios-list-section";
import { IosSwitchRow } from "../../../../../../components/ios/ios-switch-row";
import { ToolCopyButton } from "../../../../../../components/tools/tool-copy-button";
import { ToolCopyValueRow } from "../../../../../../components/tools/tool-copy-value-row";
import { formatMessage } from "../../../../../../components/tools/tool-messages";
import { ToolSelectRow } from "../../../../../../components/tools/tool-select-row";
import { ToolTextInputRow } from "../../../../../../components/tools/tool-text-input-row";
import { ToolTextPane } from "../../../../../../components/tools/tool-text-pane";
import { quoteBash } from "../web-shared/quote-bash";
import {
  buildCommitMessage,
  commitTypes,
  validateCommit,
  type CommitDraft,
  type CommitIssue,
  type CommitType,
} from "./git-text";

interface CommitPanelProps {
  readonly messages: ToolMessages<GitToolkitMessageKey>;
}

const typeDescriptionKeys = {
  feat: "A new feature",
  fix: "A bug fix",
  docs: "Documentation only",
  style: "Formatting that does not change behavior",
  refactor: "A code change that is neither a fix nor a feature",
  perf: "A performance improvement",
  test: "Adding or fixing tests",
  build: "Build system or dependencies",
  ci: "Continuous integration",
  chore: "Maintenance that does not touch source or tests",
  revert: "Reverts an earlier commit",
} as const satisfies Record<CommitType, GitToolkitMessageKey>;

const issueKeys = {
  "missing-description": "Add a short description.",
  "header-too-long": "Keep the header under 72 characters.",
  "not-imperative": "Use the imperative mood, such as “add” instead of “added” or “adds”.",
  capitalized: "Start the description with a lowercase letter.",
  "trailing-period": "Leave out the period at the end of the description.",
  "invalid-scope":
    "Use only letters, numbers, dots, slashes, hyphens, and underscores in the scope.",
} as const satisfies Record<CommitIssue, GitToolkitMessageKey>;

export function CommitPanel({ messages }: CommitPanelProps): React.JSX.Element {
  const [draft, setDraft] = useState<CommitDraft>({
    body: "",
    breaking: false,
    breakingDescription: "",
    description: "",
    issues: "",
    scope: "",
    type: "feat",
  });
  const message = buildCommitMessage(draft);
  const { header, issues } = validateCommit(draft);
  const [, ...rest] = message.split("\n\n");
  const command = [
    "git commit",
    `-m ${quoteBash(header)}`,
    ...rest.map(function quotePart(part) {
      return `-m ${quoteBash(part)}`;
    }),
  ].join(" ");

  function update(change: Partial<CommitDraft>) {
    setDraft(function applyChange(current) {
      return { ...current, ...change };
    });
  }

  return (
    <>
      <IosListSection className="px-0">
        <ToolSelectRow
          label={messages["Commit type"]}
          value={draft.type}
          options={commitTypes.map(function createOption(type) {
            return { value: type, label: `${type} — ${messages[typeDescriptionKeys[type]]}` };
          })}
          onChange={function selectType(type) {
            update({ type });
          }}
        />
        <ToolTextInputRow
          label={messages.Scope}
          value={draft.scope}
          placeholder="auth"
          monospace
          onChange={function updateScope(scope) {
            update({ scope });
          }}
        />
        <ToolTextInputRow
          label={messages["Short description"]}
          value={draft.description}
          placeholder={messages["add login form"]}
          onChange={function updateDescription(description) {
            update({ description });
          }}
        />
        <IosSwitchRow
          label={messages["Breaking change"]}
          checked={draft.breaking}
          onCheckedChange={function updateBreaking(breaking) {
            update({ breaking });
          }}
        />
        {draft.breaking ? (
          <ToolTextInputRow
            label={messages["Breaking change"]}
            value={draft.breakingDescription}
            placeholder={messages["What breaks and how to migrate"]}
            onChange={function updateBreakingDescription(breakingDescription) {
              update({ breakingDescription });
            }}
          />
        ) : null}
        <ToolTextInputRow
          label={messages.Issues}
          value={draft.issues}
          placeholder={messages["123, ABC-45"]}
          onChange={function updateIssues(issueText) {
            update({ issues: issueText });
          }}
        />
      </IosListSection>
      <div className="grid gap-6 lg:grid-cols-2 lg:gap-5">
        <ToolTextPane
          heading={messages.Body}
          value={draft.body}
          placeholder={messages["Explain what changed and why."]}
          size="sm"
          onChange={function updateBody(body) {
            update({ body });
          }}
        />
        <ToolTextPane
          heading={messages["Commit message"]}
          value={message}
          monospace
          size="sm"
          action={
            <ToolCopyButton label={messages.Copy} copiedLabel={messages.Copied} value={message} />
          }
          footer={
            <div aria-live="polite" className="flex flex-col gap-1">
              <Text
                className={
                  header.length > 72
                    ? "text-ios-footnote text-ios-red"
                    : "text-ios-footnote text-ios-secondary-label"
                }
              >
                {formatMessage(messages["Header: {count} of 72 characters"], {
                  count: header.length,
                })}
              </Text>
              {issues.length === 0 ? (
                <Text className="flex items-center gap-1.5 text-ios-footnote font-semibold text-ios-green [&_svg]:size-4">
                  <CheckCircleIcon aria-hidden="true" />
                  {messages["Looks good."]}
                </Text>
              ) : (
                issues.map(function renderIssue(issue) {
                  return (
                    <Text key={issue} className="text-ios-footnote text-ios-orange">
                      {messages[issueKeys[issue]]}
                    </Text>
                  );
                })
              )}
            </div>
          }
        />
      </div>
      <IosListSection className="px-0">
        <ToolCopyValueRow
          label={messages.Command}
          value={draft.description.trim() ? command : ""}
          monospace
          copyLabel={messages.Copy}
          copiedLabel={messages.Copied}
        />
      </IosListSection>
    </>
  );
}
