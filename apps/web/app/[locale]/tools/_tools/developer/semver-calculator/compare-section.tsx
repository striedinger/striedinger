"use client";
import type * as React from "react";

import { Text } from "@workspace/ui/components/text";
import { useState } from "react";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { SemverCalculatorMessageKey } from "./semver-calculator-messages";
import type { SemverTools } from "./semver-labels";

import { IosListSection } from "../../../../../../components/ios/ios-list-section";
import { formatMessage } from "../../../../../../components/tools/tool-messages";
import { EditableValueRow } from "../web-shared/editable-value-row";
import { bumpLabelKeys } from "./semver-labels";

interface CompareSectionProps {
  readonly isLoose: boolean;
  readonly messages: ToolMessages<SemverCalculatorMessageKey>;
  readonly tools: SemverTools;
}

function isBumpType(value: string): value is keyof typeof bumpLabelKeys {
  return Object.hasOwn(bumpLabelKeys, value);
}

export function CompareSection<Props extends CompareSectionProps>({
  isLoose,
  messages,
  tools,
}: Readonly<Props>): React.JSX.Element {
  const [first, setFirst] = useState("2.0.0-rc.1");
  const [second, setSecond] = useState("2.0.0");
  const comparison = tools.compareVersions(first, second, isLoose);
  const values = { first: first.trim(), second: second.trim() };
  const summary =
    comparison === undefined
      ? messages["Not a valid semantic version."]
      : comparison.order < 0
        ? formatMessage(messages["{first} is lower than {second}."], values)
        : comparison.order > 0
          ? formatMessage(messages["{first} is higher than {second}."], values)
          : formatMessage(messages["{first} equals {second}."], values);
  const difference = comparison?.difference;

  return (
    <IosListSection
      className="px-0"
      header={messages.Compare}
      footer={
        <span aria-live="polite" className="flex flex-col gap-1">
          <Text as="span" className={comparison ? "text-ios-label" : "text-ios-red"}>
            {summary}
          </Text>
          {difference ? (
            <span>
              {formatMessage(messages["They differ in: {part}."], {
                part: isBumpType(difference) ? messages[bumpLabelKeys[difference]] : difference,
              })}
            </span>
          ) : null}
        </span>
      }
    >
      <EditableValueRow
        label={messages["First version"]}
        value={first}
        copyLabel={messages.Copy}
        copiedLabel={messages.Copied}
        onChange={setFirst}
      />
      <EditableValueRow
        label={messages["Second version"]}
        value={second}
        copyLabel={messages.Copy}
        copiedLabel={messages.Copied}
        onChange={setSecond}
      />
    </IosListSection>
  );
}
