"use client";
import type * as React from "react";

import { Text } from "@workspace/ui/components/text";
import { cn } from "@workspace/ui/lib/utils";

import { iosChipButtonClassName } from "../../../../../../components/ios/ios-button-styles";
import { IosListSection } from "../../../../../../components/ios/ios-list-section";
import { formatMessage } from "../../../../../../components/tools/tool-messages";
import { formatPrecise } from "../shared/calculator-format";

export interface CalculationRecord {
  readonly expression: string;
  readonly id: number;
  readonly value: number;
}

interface CalculatorHistoryProps {
  readonly clearLabel: string;
  readonly emptyLabel: string;
  readonly heading: string;
  readonly history: readonly CalculationRecord[];
  readonly insertLabel: string;
  readonly locale: string;
  readonly onClear: () => void;
  readonly onInsert: (value: number) => void;
}

export function CalculatorHistory({
  clearLabel,
  emptyLabel,
  heading,
  history,
  insertLabel,
  locale,
  onClear,
  onInsert,
}: CalculatorHistoryProps): React.JSX.Element {
  return (
    <section className="flex flex-col gap-2">
      <div className="flex min-h-8 items-center justify-between gap-3 px-5">
        <Text as="h2" className="text-ios-subheadline font-semibold text-ios-secondary-label">
          {heading}
        </Text>
        {history.length > 0 ? (
          <button type="button" className={cn(iosChipButtonClassName)} onClick={onClear}>
            {clearLabel}
          </button>
        ) : null}
      </div>
      <IosListSection className="px-0">
        {history.length === 0 ? (
          <li className="px-4 py-3">
            <Text className="text-ios-body text-ios-secondary-label">{emptyLabel}</Text>
          </li>
        ) : (
          history.map(function renderRecord(record) {
            const formattedValue = formatPrecise(locale, record.value);
            return (
              <li
                key={record.id}
                className="relative not-last:after:absolute not-last:after:right-0 not-last:after:bottom-0 not-last:after:left-4 not-last:after:h-px not-last:after:scale-y-50 not-last:after:bg-ios-separator"
              >
                <button
                  type="button"
                  aria-label={formatMessage(insertLabel, { value: formattedValue })}
                  className="flex min-h-11 w-full flex-col items-end gap-0.5 px-4 py-2 text-right outline-none focus-visible:bg-ios-fill active:bg-ios-grouped-cell-pressed"
                  onClick={function insertRecord() {
                    onInsert(record.value);
                  }}
                >
                  <Text
                    as="span"
                    family="mono"
                    className="text-ios-subheadline wrap-anywhere text-ios-secondary-label"
                  >
                    {record.expression}
                  </Text>
                  <Text
                    as="span"
                    className="text-ios-body font-semibold text-ios-label tabular-nums"
                  >
                    = {formattedValue}
                  </Text>
                </button>
              </li>
            );
          })
        )}
      </IosListSection>
    </section>
  );
}
