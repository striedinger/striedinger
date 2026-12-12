"use client";
import type * as React from "react";

import { useState } from "react";

import type { MathPanelProps } from "./math-panel-props";

import { IosListSection } from "../../../../../../components/ios/ios-list-section";
import { ToolCopyButton } from "../../../../../../components/tools/tool-copy-button";
import { ToolNumberRow } from "../../../../../../components/tools/tool-number-row";
import { ToolTextPane } from "../../../../../../components/tools/tool-text-pane";
import { formatPrecise } from "../shared/calculator-format";
import { ResultHero } from "../shared/result-hero";
import { exactIntegerPower, nthRoot } from "./algebra";

const inlineDigitLimit = 24;

export function PowerRootPanel({ locale, messages }: MathPanelProps): React.JSX.Element {
  const [base, setBase] = useState(2);
  const [exponent, setExponent] = useState(10);
  const [radicand, setRadicand] = useState(27);
  const [degree, setDegree] = useState(3);
  const exact = exactIntegerPower(base, exponent);
  const exactDigits = exact === null ? null : exact.toString();
  const power = base ** exponent;
  const root = nthRoot(radicand, degree);

  return (
    <>
      <IosListSection className="px-0" header={messages.Power}>
        <ToolNumberRow label={messages.Base} value={base} onChange={setBase} />
        <ToolNumberRow label={messages.Exponent} value={exponent} onChange={setExponent} />
      </IosListSection>
      <ResultHero
        label={`${formatPrecise(locale, base)}^${formatPrecise(locale, exponent)}`}
        value={
          exactDigits !== null && exactDigits.length <= inlineDigitLimit
            ? exactDigits
            : formatPrecise(locale, power)
        }
      />
      {exactDigits !== null && exactDigits.length > inlineDigitLimit ? (
        <ToolTextPane
          heading={messages["Exact value"]}
          value={exactDigits}
          monospace
          size="sm"
          action={
            <ToolCopyButton
              label={messages.Copy}
              copiedLabel={messages.Copied}
              value={exactDigits}
            />
          }
        />
      ) : null}
      <IosListSection className="px-0" header={messages.Root}>
        <ToolNumberRow label={messages.Radicand} value={radicand} onChange={setRadicand} />
        <ToolNumberRow label={messages.Degree} value={degree} onChange={setDegree} />
      </IosListSection>
      <ResultHero
        label={`${formatPrecise(locale, degree)}√${formatPrecise(locale, radicand)}`}
        value={Number.isNaN(root) ? messages["No real root"] : formatPrecise(locale, root)}
        isError={Number.isNaN(root)}
        detail={`x^(1 ÷ ${formatPrecise(locale, degree)})`}
      />
    </>
  );
}
