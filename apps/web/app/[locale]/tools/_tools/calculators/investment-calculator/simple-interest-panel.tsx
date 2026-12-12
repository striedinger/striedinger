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
import { simpleInterest } from "./investment";

export function SimpleInterestPanel({
  currency,
  locale,
  messages,
}: InvestmentPanelProps): React.JSX.Element {
  const [principal, setPrincipal] = useState(10_000);
  const [ratePercent, setRatePercent] = useState(5);
  const [years, setYears] = useState(3);
  const result = simpleInterest(
    finiteOrZero(principal),
    finiteOrZero(ratePercent),
    finiteOrZero(years),
  );

  function money(value: number) {
    return formatCurrency(locale, currency, value);
  }

  return (
    <>
      <IosListSection className="px-0">
        <ToolNumberRow
          label={messages.Principal}
          value={principal}
          min={0}
          unit={getCurrencySymbol(locale, currency)}
          onChange={setPrincipal}
        />
        <ToolNumberRow
          label={messages["Annual interest rate"]}
          value={ratePercent}
          unit="%"
          onChange={setRatePercent}
        />
        <ToolNumberRow label={messages.Years} value={years} min={0} onChange={setYears} />
      </IosListSection>
      <ResultHero label={messages.Interest} value={money(result.interest)} detail="I = P × r × t" />
      <ResultRows
        copyLabel={messages.Copy}
        copiedLabel={messages.Copied}
        rows={[
          [messages.Principal, money(finiteOrZero(principal))],
          [messages.Interest, money(result.interest)],
          [messages["Total amount"], money(result.total)],
        ]}
      />
    </>
  );
}
