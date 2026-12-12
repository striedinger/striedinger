"use client";
import type * as React from "react";

import { useState } from "react";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { GitToolkitMessageKey } from "./git-toolkit-messages";

import { IosListSection } from "../../../../../../components/ios/ios-list-section";
import { ToolCopyValueRow } from "../../../../../../components/tools/tool-copy-value-row";
import { ToolSelectRow } from "../../../../../../components/tools/tool-select-row";
import { ToolSliderRow } from "../../../../../../components/tools/tool-slider-row";
import { ToolTextInputRow } from "../../../../../../components/tools/tool-text-input-row";
import { branchPrefixes, buildBranchName, type BranchDraft } from "./git-text";

interface BranchPanelProps {
  readonly messages: ToolMessages<GitToolkitMessageKey>;
}

export function BranchPanel({ messages }: BranchPanelProps): React.JSX.Element {
  const [draft, setDraft] = useState<BranchDraft>({
    description: "Add OAuth login",
    maxLength: 50,
    prefix: "feat/",
    separator: "-",
    ticket: "ABC-123",
  });
  const branchName = buildBranchName(draft);

  function update(change: Partial<BranchDraft>) {
    setDraft(function applyChange(current) {
      return { ...current, ...change };
    });
  }

  return (
    <>
      <IosListSection className="px-0">
        <ToolSelectRow
          label={messages.Prefix}
          value={draft.prefix}
          options={branchPrefixes.map(function createOption(prefix) {
            return { value: prefix, label: prefix || messages.None };
          })}
          onChange={function selectPrefix(prefix) {
            update({ prefix });
          }}
        />
        <ToolTextInputRow
          label={messages.Ticket}
          value={draft.ticket}
          placeholder={messages["ABC-123"]}
          monospace
          onChange={function updateTicket(ticket) {
            update({ ticket });
          }}
        />
        <ToolTextInputRow
          label={messages.Description}
          value={draft.description}
          placeholder={messages["Add OAuth login"]}
          onChange={function updateDescription(description) {
            update({ description });
          }}
        />
        <ToolSelectRow
          label={messages.Separator}
          value={draft.separator}
          options={[
            { value: "-", label: messages.Hyphen },
            { value: "_", label: messages.Underscore },
          ]}
          onChange={function selectSeparator(separator) {
            update({ separator });
          }}
        />
        <ToolSliderRow
          label={messages["Maximum length"]}
          min={20}
          max={100}
          value={draft.maxLength}
          onChange={function updateMaxLength(maxLength) {
            update({ maxLength });
          }}
        />
      </IosListSection>
      <IosListSection className="px-0">
        <ToolCopyValueRow
          label={messages["Branch name"]}
          value={branchName}
          monospace
          copyLabel={messages.Copy}
          copiedLabel={messages.Copied}
        />
        <ToolCopyValueRow
          label={messages.Command}
          value={branchName ? `git switch -c ${branchName}` : ""}
          monospace
          copyLabel={messages.Copy}
          copiedLabel={messages.Copied}
        />
      </IosListSection>
    </>
  );
}
