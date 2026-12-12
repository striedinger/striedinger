"use client";
import type * as React from "react";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { BatchRenameMessageKey } from "./batch-rename-messages";

import { iosChipButtonClassName } from "../../../../../../components/ios/ios-button-styles";
import { IosListSection } from "../../../../../../components/ios/ios-list-section";
import { IosSwitchRow } from "../../../../../../components/ios/ios-switch-row";
import { formatMessage } from "../../../../../../components/tools/tool-messages";
import { ToolNumberRow } from "../../../../../../components/tools/tool-number-row";
import { ToolSelectRow } from "../../../../../../components/tools/tool-select-row";
import { ToolTextInputRow } from "../../../../../../components/tools/tool-text-input-row";
import {
  extensionCases,
  nameCases,
  type ExtensionCase,
  type NameCase,
  type RenameOptions,
} from "./rename-files";

interface RenameOptionsFormProps {
  readonly messages: ToolMessages<BatchRenameMessageKey>;
  readonly onChange: (options: RenameOptions) => void;
  readonly options: RenameOptions;
  readonly regexError: boolean;
}

const tokens = ["{name}", "{ext}", "{n}", "{date}", "{time}", "{size}", "{parent}"] as const;

const caseLabelKeys = {
  keep: "Keep",
  lower: "lowercase",
  upper: "UPPERCASE",
  title: "Title Case",
  sentence: "Sentence case",
  camel: "camelCase",
  kebab: "kebab-case",
  snake: "snake_case",
} as const satisfies Record<NameCase, BatchRenameMessageKey>;

const extensionCaseLabelKeys = {
  keep: "Keep",
  lower: "lowercase",
  upper: "UPPERCASE",
} as const satisfies Record<ExtensionCase, BatchRenameMessageKey>;

export function RenameOptionsForm({
  messages,
  onChange,
  options,
  regexError,
}: RenameOptionsFormProps): React.JSX.Element {
  function update<Key extends keyof RenameOptions>(key: Key, value: RenameOptions[Key]) {
    onChange({ ...options, [key]: value });
  }

  function updateNumber(key: "counterStart" | "counterStep" | "counterPadding", value: number) {
    if (Number.isFinite(value)) update(key, Math.round(value));
  }

  return (
    <div className="flex flex-col gap-6">
      <IosListSection
        className="px-0"
        header={messages.Pattern}
        footer={
          messages[
            "Tokens: {name} name, {ext} extension, {n} counter, {date} and {time} modified, {size} size, {parent} folder. Use {n:2} for a custom padding."
          ]
        }
      >
        <ToolTextInputRow
          label={messages.Pattern}
          monospace
          value={options.pattern}
          onChange={function updatePattern(value) {
            update("pattern", value);
          }}
        />
        <li className="flex flex-wrap gap-2 px-4 py-2.5">
          {tokens.map(function renderToken(token) {
            return (
              <button
                key={token}
                type="button"
                aria-label={formatMessage(messages["Insert {token}"], { token })}
                className={`${iosChipButtonClassName} font-mono`}
                onClick={function insertToken() {
                  update("pattern", `${options.pattern}${token}`);
                }}
              >
                {token}
              </button>
            );
          })}
        </li>
      </IosListSection>
      <IosListSection className="px-0" header={messages.Counter}>
        <ToolNumberRow
          label={messages.Start}
          step={1}
          value={options.counterStart}
          onChange={function updateStart(value) {
            updateNumber("counterStart", value);
          }}
        />
        <ToolNumberRow
          label={messages.Step}
          step={1}
          value={options.counterStep}
          onChange={function updateStep(value) {
            updateNumber("counterStep", value);
          }}
        />
        <ToolNumberRow
          label={messages.Padding}
          min={0}
          max={12}
          step={1}
          value={options.counterPadding}
          onChange={function updatePadding(value) {
            updateNumber("counterPadding", Math.min(12, Math.max(0, value)));
          }}
        />
      </IosListSection>
      <IosListSection
        className="px-0"
        header={messages["Find and Replace"]}
        footer={
          regexError ? (
            <span className="text-ios-red">
              {messages["This regular expression is not valid."]}
            </span>
          ) : null
        }
      >
        <ToolTextInputRow
          label={messages.Find}
          monospace
          value={options.find}
          onChange={function updateFind(value) {
            update("find", value);
          }}
        />
        <ToolTextInputRow
          label={messages["Replace With"]}
          monospace
          value={options.replace}
          onChange={function updateReplace(value) {
            update("replace", value);
          }}
        />
        <IosSwitchRow
          label={messages["Regular Expression"]}
          checked={options.useRegex}
          onCheckedChange={function updateRegex(checked) {
            update("useRegex", checked);
          }}
        />
        <IosSwitchRow
          label={messages["Match Case"]}
          checked={options.matchCase}
          onCheckedChange={function updateMatchCase(checked) {
            update("matchCase", checked);
          }}
        />
      </IosListSection>
      <IosListSection className="px-0" header={messages["Clean Up"]}>
        <ToolSelectRow
          label={messages.Case}
          value={options.caseMode}
          options={nameCases.map(function toOption(value) {
            return { value, label: messages[caseLabelKeys[value]] };
          })}
          onChange={function updateCase(value) {
            update("caseMode", value);
          }}
        />
        <ToolSelectRow
          label={messages.Extension}
          value={options.extensionCase}
          options={extensionCases.map(function toOption(value) {
            return { value, label: messages[extensionCaseLabelKeys[value]] };
          })}
          onChange={function updateExtensionCase(value) {
            update("extensionCase", value);
          }}
        />
        <ToolTextInputRow
          label={messages.Prefix}
          value={options.prefix}
          onChange={function updatePrefix(value) {
            update("prefix", value);
          }}
        />
        <ToolTextInputRow
          label={messages.Suffix}
          value={options.suffix}
          onChange={function updateSuffix(value) {
            update("suffix", value);
          }}
        />
        <ToolTextInputRow
          label={messages["Remove Characters"]}
          monospace
          value={options.removeCharacters}
          onChange={function updateRemoved(value) {
            update("removeCharacters", value);
          }}
        />
        <IosSwitchRow
          label={messages["Trim Spaces"]}
          checked={options.trim}
          onCheckedChange={function updateTrim(checked) {
            update("trim", checked);
          }}
        />
      </IosListSection>
    </div>
  );
}
