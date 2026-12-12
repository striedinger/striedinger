"use client";
import type * as React from "react";

import { useState } from "react";

import type { InvestmentPanelProps } from "./investment-panel-props";

import { IosListSection } from "../../../../../../components/ios/ios-list-section";
import { ToolNumberRow } from "../../../../../../components/tools/tool-number-row";
import { formatCurrency, formatPercent, getCurrencySymbol } from "../shared/calculator-format";
import { ResultHero } from "../shared/result-hero";
import { ResultRows } from "../shared/result-rows";
import { compoundAnnualGrowthRate } from "./investment";

export function CagrPanel({ currency, locale, messages }: InvestmentPanelProps): React.JSX.Element {
  const [startValue, setStartValue] = useState(10_000);
  const [endValue, setEndValue] = useState(18_000);
  const [years, setYears] = useState(5);
  const currencySymbol = getCurrencySymbol(locale, currency);
  const cagr = compoundAnnualGrowthRate(startValue, endValue, years);

  return (
    <>
      <IosListSection className="px-0">
        <ToolNumberRow
          label={messages["Starting value"]}
          value={startValue}
          min={0}
          unit={currencySymbol}
          onChange={setStartValue}
        />
        <ToolNumberRow
          label={messages["Ending value"]}
          value={endValue}
          min={0}
          unit={currencySymbol}
          onChange={setEndValue}
        />
        <ToolNumberRow label={messages.Years} value={years} min={0} onChange={setYears} />
      </IosListSection>
      <ResultHero
        label={messages.CAGR}
        value={formatPercent(locale, cagr)}
        detail="CAGR = (V₁ ÷ V₀)^(1 ÷ t) − 1"
      />
      <ResultRows
        copyLabel={messages.Copy}
        copiedLabel={messages.Copied}
        rows={[
          [messages.Gain, formatCurrency(locale, currency, endValue - startValue)],
          [
            messages["Total growth"],
            startValue > 0
              ? formatPercent(locale, ((endValue - startValue) / startValue) * 100)
              : "—",
          ],
        ]}
      />
    </>
  );
}
