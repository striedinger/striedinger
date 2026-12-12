"use client";
import type * as React from "react";

import { useState } from "react";

import type { MathPanelProps } from "./math-panel-props";

import { IosListSection } from "../../../../../../components/ios/ios-list-section";
import { ToolNumberRow } from "../../../../../../components/tools/tool-number-row";
import { formatPrecise } from "../shared/calculator-format";
import { ResultHero } from "../shared/result-hero";
import { ResultRows } from "../shared/result-rows";
import { logarithm } from "./algebra";

export function LogarithmPanel({ locale, messages }: MathPanelProps): React.JSX.Element {
  const [value, setValue] = useState(1000);
  const [base, setBase] = useState(10);
  const result = logarithm(value, base);
  const isValidValue = value > 0;

  return (
    <>
      <IosListSection className="px-0">
        <ToolNumberRow label={messages.Value} value={value} min={0} onChange={setValue} />
        <ToolNumberRow label={messages.Base} value={base} min={0} onChange={setBase} />
      </IosListSection>
      <ResultHero
        label={`log${toSubscriptBase(formatPrecise(locale, base))}(${formatPrecise(locale, value)})`}
        value={
          Number.isNaN(result)
            ? messages["The value must be positive and the base positive and not 1."]
            : formatPrecise(locale, result)
        }
        isError={Number.isNaN(result)}
        detail="logᵦ(x) = ln(x) ÷ ln(b)"
      />
      <ResultRows
        copyLabel={messages.Copy}
        copiedLabel={messages.Copied}
        rows={[
          [
            `${messages["Natural logarithm"]} ln`,
            isValidValue ? formatPrecise(locale, Math.log(value)) : "—",
          ],
          [
            `${messages["Common logarithm"]} log₁₀`,
            isValidValue ? formatPrecise(locale, Math.log10(value)) : "—",
          ],
          [
            `${messages["Binary logarithm"]} log₂`,
            isValidValue ? formatPrecise(locale, Math.log2(value)) : "—",
          ],
        ]}
      />
    </>
  );
}

const subscriptDigits = "₀₁₂₃₄₅₆₇₈₉";

function toSubscriptBase(text: string) {
  return text.replaceAll(/\d/gu, function toSubscriptDigit(digit) {
    return subscriptDigits[Number(digit)] ?? digit;
  });
}
