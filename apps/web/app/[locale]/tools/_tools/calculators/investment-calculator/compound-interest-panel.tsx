"use client";
import type * as React from "react";

import { useState } from "react";

import type { InvestmentPanelProps } from "./investment-panel-props";

import { IosListSection } from "../../../../../../components/ios/ios-list-section";
import { ToolNumberRow } from "../../../../../../components/tools/tool-number-row";
import { ToolSelectRow } from "../../../../../../components/tools/tool-select-row";
import { ownKeys } from "../../../../../../lib/values";
import { getCurrencySymbol } from "../shared/calculator-format";
import { finiteOrZero } from "../shared/finite-or-zero";
import { GrowthResults } from "./growth-results";
import {
  simulateGrowth,
  type CompoundingFrequency,
  type ContributionFrequency,
  type ContributionTiming,
} from "./investment";

export function CompoundInterestPanel({
  currency,
  locale,
  messages,
}: InvestmentPanelProps): React.JSX.Element {
  const [principal, setPrincipal] = useState(10_000);
  const [ratePercent, setRatePercent] = useState(7);
  const [compounding, setCompounding] = useState<CompoundingFrequency>("monthly");
  const [years, setYears] = useState(20);
  const [contribution, setContribution] = useState(200);
  const [contributionFrequency, setContributionFrequency] =
    useState<ContributionFrequency>("monthly");
  const [contributionTiming, setContributionTiming] = useState<ContributionTiming>("end");
  const [contributionGrowth, setContributionGrowth] = useState(0);
  const currencySymbol = getCurrencySymbol(locale, currency);
  const result = simulateGrowth({
    principal: finiteOrZero(principal),
    annualRatePercent: finiteOrZero(ratePercent),
    compounding,
    years: finiteOrZero(years),
    contribution: finiteOrZero(contribution),
    contributionFrequency,
    contributionTiming,
    contributionGrowthPercent: finiteOrZero(contributionGrowth),
  });
  const compoundingLabels = {
    annually: messages.Annually,
    semiannually: messages.Semiannually,
    quarterly: messages.Quarterly,
    monthly: messages.Monthly,
    daily: messages.Daily,
    continuously: messages.Continuously,
  } as const;

  return (
    <>
      <IosListSection className="px-0">
        <ToolNumberRow
          label={messages["Initial investment"]}
          value={principal}
          min={0}
          unit={currencySymbol}
          onChange={setPrincipal}
        />
        <ToolNumberRow
          label={messages["Annual interest rate"]}
          value={ratePercent}
          unit="%"
          onChange={setRatePercent}
        />
        <ToolSelectRow
          label={messages.Compounding}
          value={compounding}
          options={ownKeys(compoundingLabels).map(function createOption(value) {
            return { value, label: compoundingLabels[value] };
          })}
          onChange={setCompounding}
        />
        <ToolNumberRow
          label={messages.Years}
          value={years}
          min={0}
          max={100}
          step={1}
          onChange={setYears}
        />
      </IosListSection>
      <IosListSection className="px-0">
        <ToolNumberRow
          label={messages.Contribution}
          value={contribution}
          min={0}
          unit={currencySymbol}
          onChange={setContribution}
        />
        <ToolSelectRow
          label={messages["Contribution frequency"]}
          value={contributionFrequency}
          options={[
            { value: "monthly", label: messages["Every month"] },
            { value: "yearly", label: messages["Every year"] },
          ]}
          onChange={setContributionFrequency}
        />
        <ToolSelectRow
          label={messages["Contribute at"]}
          value={contributionTiming}
          options={[
            { value: "start", label: messages["Start of period"] },
            { value: "end", label: messages["End of period"] },
          ]}
          onChange={setContributionTiming}
        />
        <ToolNumberRow
          label={messages["Annual contribution increase"]}
          value={contributionGrowth}
          unit="%"
          onChange={setContributionGrowth}
        />
      </IosListSection>
      <GrowthResults
        locale={locale}
        currency={currency}
        messages={messages}
        principal={finiteOrZero(principal)}
        balanceLabel={messages["Final balance"]}
        contributionsLabel={messages["Total contributions"]}
        interestLabel={messages["Total interest"]}
        finalBalance={result.finalBalance}
        totalContributions={result.totalContributions}
        totalInterest={result.totalInterest}
        years={result.years}
        detail="A = P × (1 + r ÷ n)ⁿᵗ"
      />
    </>
  );
}
