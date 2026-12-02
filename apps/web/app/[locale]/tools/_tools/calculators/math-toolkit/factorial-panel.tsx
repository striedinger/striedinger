"use client";

import { useState } from "react";

import type { MathPanelProps } from "./math-panel-props";

import { IosListSection } from "../../../../../../components/ios/ios-list-section";
import { ToolCopyButton } from "../../../../../../components/tools/tool-copy-button";
import { formatMessage } from "../../../../../../components/tools/tool-messages";
import { ToolNumberRow } from "../../../../../../components/tools/tool-number-row";
import { ToolTextPane } from "../../../../../../components/tools/tool-text-pane";
import { useDebouncedValue } from "../../../../../../lib/tools/use-debounced-value";
import { formatNumber } from "../shared/calculator-format";
import { ResultHero } from "../shared/result-hero";
import { ResultRows } from "../shared/result-rows";
import { countTrailingZeros, doubleFactorial, factorial } from "./big-integers";
import { toSuperscript } from "./superscript";

const maxFactorial = 5000;

/** Writes a long integer as its leading digits times a power of ten, such as 1.2345 × 10¹⁵. */
function toScientific(digits: string) {
  if (digits.length <= 15) return digits;
  return `${digits[0]}.${digits.slice(1, 7)} × 10${toSuperscript(digits.length - 1)}`;
}

export function FactorialPanel({ locale, messages }: MathPanelProps) {
  const [n, setN] = useState(20);
  const debouncedN = useDebouncedValue(n, 150);
  const isValid = Number.isInteger(debouncedN) && debouncedN >= 0 && debouncedN <= maxFactorial;

  if (!isValid) {
    return (
      <>
        <IosListSection className="px-0">
          <ToolNumberRow label="n" value={n} min={0} max={maxFactorial} step={1} onChange={setN} />
        </IosListSection>
        <ResultHero
          isError
          label={messages.Factorial}
          value={formatMessage(messages["Enter a whole number from 0 to {max}."], {
            max: maxFactorial,
          })}
        />
      </>
    );
  }

  const digits = factorial(debouncedN).toString();
  const doubleDigits = doubleFactorial(debouncedN).toString();

  return (
    <>
      <IosListSection className="px-0">
        <ToolNumberRow label="n" value={n} min={0} max={maxFactorial} step={1} onChange={setN} />
      </IosListSection>
      <ResultHero label={`${debouncedN}!`} value={toScientific(digits)} />
      <ResultRows
        copyLabel={messages.Copy}
        copiedLabel={messages.Copied}
        rows={[
          [messages.Digits, formatNumber(locale, digits.length)],
          [messages["Trailing zeros"], formatNumber(locale, countTrailingZeros(digits))],
          [`${messages["Double factorial"]} ${debouncedN}!!`, toScientific(doubleDigits)],
          [`${messages.Digits} (${debouncedN}!!)`, formatNumber(locale, doubleDigits.length)],
        ]}
      />
      <ToolTextPane
        heading={messages["Exact value"]}
        value={digits}
        monospace
        size={digits.length > 400 ? "lg" : "sm"}
        action={
          <ToolCopyButton label={messages.Copy} copiedLabel={messages.Copied} value={digits} />
        }
      />
    </>
  );
}
