"use client";
import type * as React from "react";

import { useState } from "react";

import type { InvestmentPanelProps } from "./investment-panel-props";

import { IosListSection } from "../../../../../../components/ios/ios-list-section";
import { ToolNumberRow } from "../../../../../../components/tools/tool-number-row";
import { formatCurrency, formatPercent, getCurrencySymbol } from "../shared/calculator-format";
import { ResultHero } from "../shared/result-hero";
import { ResultRows } from "../shared/result-rows";
import { returnOnInvestment } from "./investment";

export function RoiPanel({ currency, locale, messages }: InvestmentPanelProps): React.JSX.Element {
  const [cost, setCost] = useState(5000);
  const [finalValue, setFinalValue] = useState(6500);
  const [years, setYears] = useState(2);
  const currencySymbol = getCurrencySymbol(locale, currency);
  const result = returnOnInvestment(cost, finalValue, years);

  return (
    <>
      <IosListSection className="px-0">
        <ToolNumberRow
          label={messages["Amount invested"]}
          value={cost}
          min={0}
          unit={currencySymbol}
          onChange={setCost}
        />
        <ToolNumberRow
          label={messages["Final value"]}
          value={finalValue}
          min={0}
          unit={currencySymbol}
          onChange={setFinalValue}
        />
        <ToolNumberRow label={messages.Years} value={years} min={0} onChange={setYears} />
      </IosListSection>
      <ResultHero
        label={messages.ROI}
        value={formatPercent(locale, result.roi)}
        detail="ROI = (V₁ − V₀) ÷ V₀ × 100"
      />
      <ResultRows
        copyLabel={messages.Copy}
        copiedLabel={messages.Copied}
        rows={[
          [messages.Gain, formatCurrency(locale, currency, result.gain)],
          [messages["Annualized ROI"], formatPercent(locale, result.annualized)],
        ]}
      />
    </>
  );
}
