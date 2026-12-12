"use client";
import type * as React from "react";

import { useState } from "react";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { PercentageCalculatorMessageKey } from "./percentage-calculator-messages";

import { IosListSection } from "../../../../../../components/ios/ios-list-section";
import { IosSegmentedControl } from "../../../../../../components/ios/ios-segmented-control";
import { ToolCopyValueRow } from "../../../../../../components/tools/tool-copy-value-row";
import { ToolNumberRow } from "../../../../../../components/tools/tool-number-row";
import { ToolSelectRow } from "../../../../../../components/tools/tool-select-row";
import { formatPercent, formatPrecise } from "../shared/calculator-format";
import { ResultHero } from "../shared/result-hero";
import {
  applyPercent,
  percentChange,
  percentDifference,
  percentOf,
  reversePercent,
  whatPercent,
  type PercentDirection,
} from "./percentage";

interface PercentageCalculatorProps {
  readonly locale: string;
  readonly messages: ToolMessages<PercentageCalculatorMessageKey>;
}

const percentageModes = [
  "percent-of",
  "what-percent",
  "change",
  "difference",
  "add-subtract",
  "reverse",
] as const;

type PercentageMode = (typeof percentageModes)[number];

const modeLabelKeys = {
  "percent-of": "X% of Y",
  "what-percent": "X is what % of Y",
  change: "Percentage change",
  difference: "Percentage difference",
  "add-subtract": "Add or subtract a percentage",
  reverse: "Reverse percentage",
} as const satisfies Record<PercentageMode, PercentageCalculatorMessageKey>;

const inputLabelKeys = {
  "percent-of": ["Percentage", "Value"],
  "what-percent": ["Part", "Whole"],
  change: ["From", "To"],
  difference: ["First value", "Second value"],
  "add-subtract": ["Value", "Percentage"],
  reverse: ["Final value", "Percentage"],
} as const satisfies Record<
  PercentageMode,
  readonly [PercentageCalculatorMessageKey, PercentageCalculatorMessageKey]
>;

const modeNoteKeys: Partial<Record<PercentageMode, PercentageCalculatorMessageKey>> = {
  change: "Percentage change compares the new value with the starting value.",
  difference:
    "Percentage difference compares two values against their average, so their order does not matter.",
  reverse: "Reverse percentage finds the value before a percentage was added or taken off.",
};

interface PercentageOutcome {
  readonly formula: string;
  readonly label: string;
  readonly value: string;
  readonly extra?: { readonly label: string; readonly value: string };
}

export function PercentageCalculator({
  locale,
  messages,
}: PercentageCalculatorProps): React.JSX.Element {
  const [mode, setMode] = useState<PercentageMode>("percent-of");
  const [first, setFirst] = useState(15);
  const [second, setSecond] = useState(80);
  const [direction, setDirection] = useState<PercentDirection>("increase");
  const [firstLabelKey, secondLabelKey] = inputLabelKeys[mode];
  const usesDirection = mode === "add-subtract" || mode === "reverse";
  const firstIsPercent = mode === "percent-of";
  const secondIsPercent = usesDirection;
  const noteKey = modeNoteKeys[mode];

  function number(value: number) {
    return formatPrecise(locale, value, 10);
  }

  function percent(value: number) {
    return formatPercent(locale, value, 4);
  }

  function calculate(): PercentageOutcome {
    const sign = direction === "increase" ? "+" : "−";
    switch (mode) {
      case "percent-of": {
        const result = percentOf(first, second);
        return {
          label: messages.Result,
          value: number(result),
          formula: `${percent(first)} × ${number(second)} = ${number(result)}`,
        };
      }
      case "what-percent": {
        const result = whatPercent(first, second);
        return {
          label: messages.Result,
          value: percent(result),
          formula: `${number(first)} ÷ ${number(second)} × 100 = ${percent(result)}`,
        };
      }
      case "change": {
        const result = percentChange(first, second);
        return {
          label:
            result > 0 ? messages.Increase : result < 0 ? messages.Decrease : messages["No change"],
          value: percent(Math.abs(result)),
          formula: `(${number(second)} − ${number(first)}) ÷ |${number(first)}| × 100 = ${percent(result)}`,
          extra: { label: messages.Difference, value: number(second - first) },
        };
      }
      case "difference": {
        const result = percentDifference(first, second);
        return {
          label: messages["Percentage difference"],
          value: percent(result),
          formula: `|${number(first)} − ${number(second)}| ÷ ((|${number(first)}| + |${number(second)}|) ÷ 2) × 100 = ${percent(result)}`,
          extra: { label: messages.Difference, value: number(Math.abs(first - second)) },
        };
      }
      case "add-subtract": {
        const result = applyPercent(first, second, direction);
        return {
          label: messages.Result,
          value: number(result),
          formula: `${number(first)} × (1 ${sign} ${number(second)} ÷ 100) = ${number(result)}`,
          extra: { label: messages["Amount of change"], value: number(result - first) },
        };
      }
      case "reverse": {
        const result = reversePercent(first, second, direction);
        return {
          label: messages["Original value"],
          value: number(result),
          formula: `${number(first)} ÷ (1 ${sign} ${number(second)} ÷ 100) = ${number(result)}`,
          extra: { label: messages["Amount of change"], value: number(first - result) },
        };
      }
      default:
        throw new RangeError("Unexpected mode");
    }
  }

  const hasInputs = Number.isFinite(first) && Number.isFinite(second);
  const outcome = calculate();

  return (
    <>
      <IosListSection className="px-0" footer={noteKey ? messages[noteKey] : undefined}>
        <ToolSelectRow
          label={messages.Calculation}
          value={mode}
          options={percentageModes.map(function createOption(value) {
            return { value, label: messages[modeLabelKeys[value]] };
          })}
          onChange={setMode}
        />
        <ToolNumberRow
          label={messages[firstLabelKey]}
          value={first}
          unit={firstIsPercent ? "%" : ""}
          onChange={setFirst}
        />
        <ToolNumberRow
          label={messages[secondLabelKey]}
          value={second}
          unit={secondIsPercent ? "%" : ""}
          onChange={setSecond}
        />
      </IosListSection>
      {usesDirection ? (
        <IosSegmentedControl
          label={messages.Direction}
          value={direction}
          options={[
            {
              value: "increase",
              label: mode === "reverse" ? messages.Increase : messages.Add,
            },
            {
              value: "decrease",
              label: mode === "reverse" ? messages.Decrease : messages.Subtract,
            },
          ]}
          onChange={setDirection}
        />
      ) : null}
      <ResultHero
        label={outcome.label}
        value={hasInputs ? outcome.value : messages["Enter both values to see the result."]}
        detail={hasInputs ? outcome.formula : undefined}
      />
      {outcome.extra && hasInputs ? (
        <IosListSection className="px-0">
          <ToolCopyValueRow
            label={outcome.extra.label}
            value={outcome.extra.value}
            copyLabel={messages.Copy}
            copiedLabel={messages.Copied}
          />
        </IosListSection>
      ) : null}
    </>
  );
}
