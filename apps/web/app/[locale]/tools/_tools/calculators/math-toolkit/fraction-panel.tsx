"use client";
import type * as React from "react";

import { useState } from "react";

import type { MathPanelProps } from "./math-panel-props";

import { IosListSection } from "../../../../../../components/ios/ios-list-section";
import { IosSegmentedControl } from "../../../../../../components/ios/ios-segmented-control";
import { ToolTextInputRow } from "../../../../../../components/tools/tool-text-input-row";
import { ownKeys } from "../../../../../../lib/values";
import { ResultHero } from "../shared/result-hero";
import { ResultRows } from "../shared/result-rows";
import {
  addFractions,
  approximateFraction,
  divideFractions,
  formatFraction,
  formatMixedNumber,
  multiplyFractions,
  parseDecimal,
  parseFraction,
  subtractFractions,
  toRepeatingDecimal,
  type Fraction,
} from "./fractions";

type FractionOperation = "+" | "−" | "×" | "÷";

const operations: Readonly<
  Record<FractionOperation, (first: Fraction, second: Fraction) => Fraction | null>
> = {
  "+": addFractions,
  "−": subtractFractions,
  "×": multiplyFractions,
  "÷": divideFractions,
};

export function FractionPanel({ messages }: MathPanelProps): React.JSX.Element {
  const [firstText, setFirstText] = useState("3/4");
  const [secondText, setSecondText] = useState("1 1/2");
  const [operation, setOperation] = useState<FractionOperation>("+");
  const [decimalText, setDecimalText] = useState("0.1(6)");
  const first = parseFraction(firstText);
  const second = parseFraction(secondText);
  const result = first && second ? operations[operation](first, second) : null;
  const decimal = parseDecimal(decimalText);
  const approximation = decimal
    ? approximateFraction(Number(decimal.numerator) / Number(decimal.denominator), 100)
    : null;

  return (
    <>
      <IosListSection className="px-0">
        <ToolTextInputRow
          label={messages["First fraction"]}
          value={firstText}
          monospace
          onChange={setFirstText}
        />
        <ToolTextInputRow
          label={messages["Second fraction"]}
          value={secondText}
          monospace
          onChange={setSecondText}
        />
      </IosListSection>
      <IosSegmentedControl
        label={messages.Operation}
        value={operation}
        options={ownKeys(operations).map(function createOption(value) {
          return { value, label: value };
        })}
        onChange={setOperation}
      />
      {result ? (
        <>
          <ResultHero
            label={`${firstText.trim()} ${operation} ${secondText.trim()}`}
            value={formatFraction(result)}
          />
          <ResultRows
            copyLabel={messages.Copy}
            copiedLabel={messages.Copied}
            rows={[
              [messages.Simplified, formatFraction(result)],
              [messages["Mixed number"], formatMixedNumber(result)],
              [messages.Decimal, toRepeatingDecimal(result)],
            ]}
          />
        </>
      ) : (
        <ResultHero
          isError
          label={messages.Result}
          value={
            first && second
              ? messages["Division by zero isn't defined."]
              : messages["Enter fractions like 3/4, 1 1/2, or 0.75."]
          }
        />
      )}
      <IosListSection
        className="px-0"
        header={messages["Decimal to fraction"]}
        footer={messages["Put repeating digits in parentheses: 0.1(6) is 1/6."]}
      >
        <ToolTextInputRow
          label={messages.Decimal}
          value={decimalText}
          monospace
          onChange={setDecimalText}
        />
      </IosListSection>
      {decimal ? (
        <ResultRows
          copyLabel={messages.Copy}
          copiedLabel={messages.Copied}
          rows={[
            [messages.Fraction, formatFraction(decimal)],
            [messages["Mixed number"], formatMixedNumber(decimal)],
            ...(approximation
              ? [
                  [
                    messages["Closest fraction with a denominator up to 100"],
                    formatFraction(approximation),
                  ] as const,
                ]
              : []),
          ]}
        />
      ) : (
        <ResultHero
          isError
          label={messages.Fraction}
          value={messages["Enter a decimal such as 0.375 or 0.(3)."]}
        />
      )}
    </>
  );
}
