"use client";
import type * as React from "react";

import { useState } from "react";

import type { MathPanelProps } from "./math-panel-props";

import { IosListSection } from "../../../../../../components/ios/ios-list-section";
import { ToolNumberRow } from "../../../../../../components/tools/tool-number-row";
import { formatPrecise } from "../shared/calculator-format";
import { ResultHero } from "../shared/result-hero";
import { ResultRows } from "../shared/result-rows";
import { divisionRemainders } from "./algebra";

export function ModuloPanel({ locale, messages }: MathPanelProps): React.JSX.Element {
  const [dividend, setDividend] = useState(-17);
  const [divisor, setDivisor] = useState(5);
  const result =
    Number.isFinite(dividend) && Number.isFinite(divisor)
      ? divisionRemainders(dividend, divisor)
      : null;

  function number(value: number) {
    return formatPrecise(locale, value);
  }

  return (
    <>
      <IosListSection
        className="px-0"
        footer={
          messages[
            "Remainder follows the sign of the dividend (% in C and JavaScript). Modulo follows the sign of the divisor (% in Python). Euclidean modulo is never negative."
          ]
        }
      >
        <ToolNumberRow label={messages.Dividend} value={dividend} onChange={setDividend} />
        <ToolNumberRow label={messages.Divisor} value={divisor} onChange={setDivisor} />
      </IosListSection>
      {result ? (
        <>
          <ResultHero
            label={`${number(dividend)} mod ${number(divisor)}`}
            value={number(result.modulo)}
            detail={`${number(dividend)} = ${number(divisor)} × ${number(result.flooredQuotient)} + ${number(result.modulo)}`}
          />
          <ResultRows
            copyLabel={messages.Copy}
            copiedLabel={messages.Copied}
            rows={[
              [messages["Truncated quotient"], number(result.truncatedQuotient)],
              [messages.Remainder, number(result.remainder)],
              [messages["Floored quotient"], number(result.flooredQuotient)],
              [messages.Modulo, number(result.modulo)],
              [messages["Euclidean modulo"], number(result.euclidean)],
            ]}
          />
        </>
      ) : (
        <ResultHero
          isError
          label={messages.Modulo}
          value={messages["The divisor can't be zero."]}
        />
      )}
    </>
  );
}
