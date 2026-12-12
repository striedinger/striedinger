"use client";
import type * as React from "react";

import { CheckIcon } from "@workspace/icons/check-icon";
import { CloseIcon } from "@workspace/icons/close-icon";
import { Text } from "@workspace/ui/components/text";
import { useState } from "react";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { SemverCalculatorMessageKey } from "./semver-calculator-messages";
import type { SemverTools } from "./semver-labels";
import type { ComparatorOperator } from "./semver-tools";

import { IosListSection } from "../../../../../../components/ios/ios-list-section";
import { IosValueRow } from "../../../../../../components/ios/ios-value-row";
import { formatMessage } from "../../../../../../components/tools/tool-messages";
import { ToolTextPane } from "../../../../../../components/tools/tool-text-pane";
import { hasText } from "../../../../../../lib/values";
import { EditableValueRow } from "../web-shared/editable-value-row";

interface RangeSectionProps {
  readonly includePrerelease: boolean;
  readonly isLoose: boolean;
  readonly locale: string;
  readonly messages: ToolMessages<SemverCalculatorMessageKey>;
  readonly tools: SemverTools;
}

const operatorKeys = {
  "": "exactly {version}",
  "=": "exactly {version}",
  ">=": "at least {version}",
  ">": "greater than {version}",
  "<": "lower than {version}",
  "<=": "at most {version}",
} as const satisfies Record<ComparatorOperator, SemverCalculatorMessageKey>;

export function RangeSection<Props extends RangeSectionProps>({
  includePrerelease,
  isLoose,
  locale,
  messages,
  tools,
}: Readonly<Props>): React.JSX.Element {
  const [range, setRange] = useState("^1.2.0 || ~2.3");
  const [versions, setVersions] = useState("1.2.0\n1.9.4\n2.0.0\n2.3.5\n2.4.0\n1.5.0-beta.1");
  const explanation = tools.explainRange(range, isLoose, includePrerelease);
  const check = explanation
    ? tools.checkVersions(range, versions.split("\n"), isLoose, includePrerelease)
    : undefined;
  const conjunction = new Intl.ListFormat(locale, { type: "conjunction" });
  const disjunction = new Intl.ListFormat(locale, { type: "disjunction" });
  const meaning = explanation
    ? disjunction.format(
        explanation.comparatorSets.map(function describeSet(
          comparators: Readonly<(typeof explanation.comparatorSets)[number]>,
        ) {
          return conjunction.format(
            comparators.map(function describeComparator(comparator) {
              return comparator.version
                ? formatMessage(messages[operatorKeys[comparator.operator]], {
                    version: comparator.version,
                  })
                : messages["any version"];
            }),
          );
        }),
      )
    : "";

  return (
    <>
      <IosListSection
        className="px-0"
        header={messages.Range}
        footer={
          explanation ? undefined : (
            <span role="alert" className="text-ios-red">
              {messages["Not a valid range."]}
            </span>
          )
        }
      >
        <EditableValueRow
          label={messages["npm range"]}
          value={range}
          invalid={!explanation}
          copyLabel={messages.Copy}
          copiedLabel={messages.Copied}
          onChange={setRange}
        />
        {explanation ? (
          <>
            <IosValueRow label={messages.Means} value={meaning} />
            <IosValueRow
              label={messages.Comparators}
              value={explanation.normalized}
              monospaceValue
            />
            {hasText(explanation.minimum) ? (
              <IosValueRow
                label={messages["Lowest matching version"]}
                value={explanation.minimum}
                monospaceValue
              />
            ) : null}
          </>
        ) : null}
      </IosListSection>
      {check ? (
        <div className="grid gap-6 lg:grid-cols-2 lg:gap-5">
          <ToolTextPane
            heading={messages["Versions to check"]}
            value={versions}
            placeholder={messages["One version per line"]}
            monospace
            size="sm"
            onChange={setVersions}
          />
          <section className="flex flex-col" aria-live="polite">
            <Text
              as="h2"
              className="flex min-h-9 items-end px-5 pb-1.5 text-ios-subheadline font-semibold text-ios-secondary-label"
            >
              {hasText(check.highest)
                ? formatMessage(messages["Highest match: {version}"], { version: check.highest })
                : messages["No version matches."]}
            </Text>
            <ul className="m-0 list-none overflow-hidden rounded-ios-xl bg-ios-grouped-cell p-0">
              {check.results.slice(0, 200).map(function renderResult(
                result: {
                  readonly version: string;
                  readonly valid: boolean;
                  readonly satisfies: boolean;
                },
                index,
              ) {
                return (
                  <li
                    key={`${result.version}-${String(index)}`}
                    className="relative flex min-h-11 items-center gap-3 px-4 py-2 not-last:after:absolute not-last:after:right-0 not-last:after:bottom-0 not-last:after:left-4 not-last:after:h-px not-last:after:scale-y-50 not-last:after:bg-ios-separator [&_svg]:size-4.5"
                  >
                    {result.satisfies ? (
                      <CheckIcon className="shrink-0 text-ios-green" aria-hidden="true" />
                    ) : (
                      <CloseIcon className="shrink-0 text-ios-red" aria-hidden="true" />
                    )}
                    <Text
                      as="span"
                      family="mono"
                      className="min-w-0 flex-1 truncate text-ios-subheadline text-ios-label"
                    >
                      {result.version}
                    </Text>
                    <Text as="span" className="shrink-0 text-ios-footnote text-ios-secondary-label">
                      {result.satisfies ? messages.Matches : messages["Does not match"]}
                    </Text>
                  </li>
                );
              })}
            </ul>
          </section>
        </div>
      ) : null}
    </>
  );
}
