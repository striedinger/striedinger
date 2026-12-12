"use client";
import type * as React from "react";

import { useState } from "react";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { SalaryCalculatorMessageKey } from "./salary-calculator-messages";

import { IosListSection } from "../../../../../../components/ios/ios-list-section";
import { ToolNumberRow } from "../../../../../../components/tools/tool-number-row";
import { formatCurrency, formatNumber, getCurrencySymbol } from "../shared/calculator-format";
import { finiteOrZero } from "../shared/finite-or-zero";
import { ResultHero } from "../shared/result-hero";
import { ResultRows } from "../shared/result-rows";
import { freelanceRate } from "./salary";

interface FreelanceRatePanelProps {
  readonly currency: string;
  readonly locale: string;
  readonly messages: ToolMessages<SalaryCalculatorMessageKey>;
}

export function FreelanceRatePanel({
  currency,
  locale,
  messages,
}: FreelanceRatePanelProps): React.JSX.Element {
  const [netIncome, setNetIncome] = useState(60_000);
  const [expenses, setExpenses] = useState(6000);
  const [taxRate, setTaxRate] = useState(25);
  const [hoursPerWeek, setHoursPerWeek] = useState(40);
  const [daysPerWeek, setDaysPerWeek] = useState(5);
  const [vacationWeeks, setVacationWeeks] = useState(4);
  const [holidays, setHolidays] = useState(10);
  const [utilization, setUtilization] = useState(75);
  const currencySymbol = getCurrencySymbol(locale, currency);
  const result = freelanceRate({
    netIncome: finiteOrZero(netIncome),
    expenses: finiteOrZero(expenses),
    taxRatePercent: Math.min(finiteOrZero(taxRate), 99),
    hoursPerWeek: finiteOrZero(hoursPerWeek),
    daysPerWeek: finiteOrZero(daysPerWeek),
    vacationWeeks: finiteOrZero(vacationWeeks),
    holidays: finiteOrZero(holidays),
    utilizationPercent: finiteOrZero(utilization),
  });

  function money(value: number) {
    return formatCurrency(locale, currency, value);
  }

  return (
    <>
      <IosListSection className="px-0">
        <ToolNumberRow
          label={messages["Desired net income per year"]}
          value={netIncome}
          min={0}
          unit={currencySymbol}
          onChange={setNetIncome}
        />
        <ToolNumberRow
          label={messages["Business expenses per year"]}
          value={expenses}
          min={0}
          unit={currencySymbol}
          onChange={setExpenses}
        />
        <ToolNumberRow
          label={messages["Tax rate"]}
          value={taxRate}
          min={0}
          max={99}
          unit="%"
          onChange={setTaxRate}
        />
      </IosListSection>
      <IosListSection
        className="px-0"
        footer={
          messages["Not every working hour is billable: admin, sales, and learning take time too."]
        }
      >
        <ToolNumberRow
          label={messages["Hours per week"]}
          value={hoursPerWeek}
          min={0}
          max={168}
          onChange={setHoursPerWeek}
        />
        <ToolNumberRow
          label={messages["Days per week"]}
          value={daysPerWeek}
          min={0}
          max={7}
          onChange={setDaysPerWeek}
        />
        <ToolNumberRow
          label={messages["Vacation weeks"]}
          value={vacationWeeks}
          min={0}
          max={52}
          onChange={setVacationWeeks}
        />
        <ToolNumberRow
          label={messages["Public holidays"]}
          value={holidays}
          min={0}
          onChange={setHolidays}
        />
        <ToolNumberRow
          label={messages["Billable share of working time"]}
          value={utilization}
          min={0}
          max={100}
          unit="%"
          onChange={setUtilization}
        />
      </IosListSection>
      <ResultHero
        label={messages["Hourly rate"]}
        value={money(result.hourlyRate)}
        detail={`(${money(result.revenue - result.tax - finiteOrZero(expenses))} ÷ (1 − ${formatNumber(locale, finiteOrZero(taxRate))}%) + ${money(finiteOrZero(expenses))}) ÷ ${formatNumber(locale, result.billableHours, 0)} h`}
      />
      <ResultRows
        copyLabel={messages.Copy}
        copiedLabel={messages.Copied}
        rows={[
          [messages["Day rate"], money(result.dayRate)],
          [messages["Revenue needed per year"], money(result.revenue)],
          [messages["Revenue needed per month"], money(result.monthlyRevenue)],
          [messages["Estimated taxes"], money(result.tax)],
          [messages["Billable hours per year"], formatNumber(locale, result.billableHours, 0)],
        ]}
      />
    </>
  );
}
