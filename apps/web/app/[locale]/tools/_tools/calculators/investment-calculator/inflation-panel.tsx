"use client";
import type * as React from "react";

import { useState } from "react";

import type { InvestmentPanelProps } from "./investment-panel-props";

import { IosListSection } from "../../../../../../components/ios/ios-list-section";
import { ToolNumberRow } from "../../../../../../components/tools/tool-number-row";
import { formatCurrency, getCurrencySymbol } from "../shared/calculator-format";
import { finiteOrZero } from "../shared/finite-or-zero";
import { ResultHero } from "../shared/result-hero";
import { ResultRows } from "../shared/result-rows";
import { inflationImpact } from "./investment";

export function InflationPanel({
  currency,
  locale,
  messages,
}: InvestmentPanelProps): React.JSX.Element {
  const [amount, setAmount] = useState(1000);
  const [ratePercent, setRatePercent] = useState(3);
  const [years, setYears] = useState(10);
  const result = inflationImpact(
    finiteOrZero(amount),
    finiteOrZero(ratePercent),
    finiteOrZero(years),
  );

  function money(value: number) {
    return formatCurrency(locale, currency, value);
  }

  return (
    <>
      <IosListSection
        className="px-0"
        footer={messages["Prices rise with inflation, so the same money buys less each year."]}
      >
        <ToolNumberRow
          label={messages["Amount today"]}
          value={amount}
          min={0}
          unit={getCurrencySymbol(locale, currency)}
          onChange={setAmount}
        />
        <ToolNumberRow
          label={messages["Inflation rate"]}
          value={ratePercent}
          unit="%"
          onChange={setRatePercent}
        />
        <ToolNumberRow label={messages.Years} value={years} min={0} onChange={setYears} />
      </IosListSection>
      <ResultHero
        label={messages["Cost in the future"]}
        value={money(result.futureCost)}
        detail="A × (1 + i)ᵗ"
      />
      <ResultRows
        copyLabel={messages.Copy}
        copiedLabel={messages.Copied}
        rows={[
          [messages["Cost in the future"], money(result.futureCost)],
          [messages["Value in today's money"], money(result.purchasingPower)],
        ]}
      />
    </>
  );
}
