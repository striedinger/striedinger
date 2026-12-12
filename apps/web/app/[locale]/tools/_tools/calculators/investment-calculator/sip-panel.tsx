"use client";
import type * as React from "react";

import { useState } from "react";

import type { InvestmentPanelProps } from "./investment-panel-props";

import { IosListSection } from "../../../../../../components/ios/ios-list-section";
import { ToolNumberRow } from "../../../../../../components/tools/tool-number-row";
import { getCurrencySymbol } from "../shared/calculator-format";
import { finiteOrZero } from "../shared/finite-or-zero";
import { GrowthResults } from "./growth-results";
import { simulateGrowth } from "./investment";

export function SipPanel({ currency, locale, messages }: InvestmentPanelProps): React.JSX.Element {
  const [monthlyInvestment, setMonthlyInvestment] = useState(5000);
  const [ratePercent, setRatePercent] = useState(12);
  const [years, setYears] = useState(10);
  const [stepUpPercent, setStepUpPercent] = useState(0);
  const result = simulateGrowth({
    principal: 0,
    annualRatePercent: finiteOrZero(ratePercent),
    compounding: "monthly",
    years: finiteOrZero(years),
    contribution: finiteOrZero(monthlyInvestment),
    contributionFrequency: "monthly",
    contributionTiming: "start",
    contributionGrowthPercent: finiteOrZero(stepUpPercent),
  });

  return (
    <>
      <IosListSection
        className="px-0"
        footer={
          messages[
            "SIP returns assume each investment is made at the start of the month and compounds monthly."
          ]
        }
      >
        <ToolNumberRow
          label={messages["Monthly investment"]}
          value={monthlyInvestment}
          min={0}
          unit={getCurrencySymbol(locale, currency)}
          onChange={setMonthlyInvestment}
        />
        <ToolNumberRow
          label={messages["Expected annual return"]}
          value={ratePercent}
          unit="%"
          onChange={setRatePercent}
        />
        <ToolNumberRow
          label={messages.Years}
          value={years}
          min={0}
          max={100}
          step={1}
          onChange={setYears}
        />
        <ToolNumberRow
          label={messages["Annual step-up"]}
          value={stepUpPercent}
          min={0}
          unit="%"
          onChange={setStepUpPercent}
        />
      </IosListSection>
      <GrowthResults
        locale={locale}
        currency={currency}
        messages={messages}
        principal={0}
        balanceLabel={messages["Total value"]}
        contributionsLabel={messages["Invested amount"]}
        interestLabel={messages["Estimated returns"]}
        finalBalance={result.finalBalance}
        totalContributions={result.totalContributions}
        totalInterest={result.totalInterest}
        years={result.years}
        detail="FV = P × ((1 + i)ⁿ − 1) ÷ i × (1 + i)"
      />
    </>
  );
}
