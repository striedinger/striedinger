"use client";
import type * as React from "react";

import { useState } from "react";

import type { InvestmentPanelProps } from "./investment-panel-props";

import { IosListSection } from "../../../../../../components/ios/ios-list-section";
import { ToolNumberRow } from "../../../../../../components/tools/tool-number-row";
import { formatNumber, formatPercent } from "../shared/calculator-format";
import { ResultHero } from "../shared/result-hero";
import { ResultRows } from "../shared/result-rows";
import { doublingTime } from "./investment";

export function RuleOf72Panel({ locale, messages }: InvestmentPanelProps): React.JSX.Element {
  const [ratePercent, setRatePercent] = useState(8);
  const [years, setYears] = useState(10);
  const result = doublingTime(ratePercent);
  const isValidRate = ratePercent > 0;

  return (
    <>
      <IosListSection
        className="px-0"
        footer={
          messages["The rule of 72 is a quick estimate that is most accurate for rates around 8%."]
        }
      >
        <ToolNumberRow
          label={messages["Annual interest rate"]}
          value={ratePercent}
          min={0}
          unit="%"
          onChange={setRatePercent}
        />
      </IosListSection>
      <ResultHero
        label={messages["Years to double"]}
        value={isValidRate ? formatNumber(locale, result.exact) : "—"}
        detail={`72 ÷ ${formatNumber(locale, ratePercent)} = ${isValidRate ? formatNumber(locale, result.ruleOf72) : "—"}`}
      />
      <ResultRows
        copyLabel={messages.Copy}
        copiedLabel={messages.Copied}
        rows={[
          [
            messages["Rule of 72 estimate"],
            isValidRate ? formatNumber(locale, result.ruleOf72) : "—",
          ],
          [messages.Exact, isValidRate ? formatNumber(locale, result.exact, 3) : "—"],
        ]}
      />
      <IosListSection className="px-0" header={messages["Rate to double in the years below"]}>
        <ToolNumberRow label={messages.Years} value={years} min={0} onChange={setYears} />
      </IosListSection>
      <ResultRows
        copyLabel={messages.Copy}
        copiedLabel={messages.Copied}
        rows={[
          [messages["Rule of 72 estimate"], years > 0 ? formatPercent(locale, 72 / years) : "—"],
          [
            messages.Exact,
            years > 0 ? formatPercent(locale, (2 ** (1 / years) - 1) * 100, 3) : "—",
          ],
        ]}
      />
    </>
  );
}
