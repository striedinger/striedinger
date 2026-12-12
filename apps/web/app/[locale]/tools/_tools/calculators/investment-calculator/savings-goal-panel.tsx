"use client";
import type * as React from "react";

import { useState } from "react";

import type { InvestmentPanelProps } from "./investment-panel-props";

import { IosListSection } from "../../../../../../components/ios/ios-list-section";
import { IosSegmentedControl } from "../../../../../../components/ios/ios-segmented-control";
import { ToolNumberRow } from "../../../../../../components/tools/tool-number-row";
import {
  formatCurrency,
  formatMonthsDuration,
  getCurrencySymbol,
} from "../shared/calculator-format";
import { finiteOrZero } from "../shared/finite-or-zero";
import { ResultHero } from "../shared/result-hero";
import { ResultRows } from "../shared/result-rows";
import { monthlySavingNeeded, monthsToReachGoal } from "./investment";

type GoalUnknown = "monthly" | "time";

export function SavingsGoalPanel({
  currency,
  locale,
  messages,
}: InvestmentPanelProps): React.JSX.Element {
  const [unknown, setUnknown] = useState<GoalUnknown>("monthly");
  const [target, setTarget] = useState(20_000);
  const [current, setCurrent] = useState(2000);
  const [ratePercent, setRatePercent] = useState(4);
  const [years, setYears] = useState(3);
  const [monthlyDeposit, setMonthlyDeposit] = useState(400);
  const currencySymbol = getCurrencySymbol(locale, currency);
  const goal = finiteOrZero(target);
  const start = finiteOrZero(current);
  const rate = finiteOrZero(ratePercent);

  function money(value: number) {
    return formatCurrency(locale, currency, value);
  }

  let heroLabel: string;
  let heroValue: string;
  let rows: (readonly [string, string])[];
  if (unknown === "monthly") {
    const months = Math.round(finiteOrZero(years) * 12);
    const needed = monthlySavingNeeded(goal, start, rate, months);
    heroLabel = messages["Monthly saving needed"];
    heroValue = start >= goal ? messages["You already have enough."] : money(needed);
    rows = [
      [messages["Total contributions"], money(needed * months)],
      [messages["Total interest"], money(Math.max(0, goal - start - needed * months))],
    ];
  } else {
    const months = monthsToReachGoal(goal, start, rate, finiteOrZero(monthlyDeposit));
    heroLabel = messages["Time to goal"];
    heroValue = Number.isFinite(months)
      ? formatMonthsDuration(locale, months)
      : messages["The goal is never reached at this saving rate."];
    rows = Number.isFinite(months)
      ? [[messages["Total contributions"], money(finiteOrZero(monthlyDeposit) * months)]]
      : [];
  }

  return (
    <>
      <IosSegmentedControl
        label={messages["Solve for"]}
        value={unknown}
        options={[
          { value: "monthly", label: messages["Monthly saving"] },
          { value: "time", label: messages["Time to goal"] },
        ]}
        onChange={setUnknown}
      />
      <IosListSection
        className="px-0"
        footer={
          messages["Deposits are made at the end of each month and interest compounds monthly."]
        }
      >
        <ToolNumberRow
          label={messages["Target amount"]}
          value={target}
          min={0}
          unit={currencySymbol}
          onChange={setTarget}
        />
        <ToolNumberRow
          label={messages["Current savings"]}
          value={current}
          min={0}
          unit={currencySymbol}
          onChange={setCurrent}
        />
        <ToolNumberRow
          label={messages["Annual interest rate"]}
          value={ratePercent}
          unit="%"
          onChange={setRatePercent}
        />
        {unknown === "monthly" ? (
          <ToolNumberRow label={messages.Years} value={years} min={0} onChange={setYears} />
        ) : (
          <ToolNumberRow
            label={messages["Monthly saving"]}
            value={monthlyDeposit}
            min={0}
            unit={currencySymbol}
            onChange={setMonthlyDeposit}
          />
        )}
      </IosListSection>
      <ResultHero label={heroLabel} value={heroValue} />
      {rows.length > 0 ? (
        <ResultRows copyLabel={messages.Copy} copiedLabel={messages.Copied} rows={rows} />
      ) : null}
    </>
  );
}
