"use client";
import type * as React from "react";

import { useState } from "react";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { SalaryCalculatorMessageKey } from "./salary-calculator-messages";

import { IosListSection } from "../../../../../../components/ios/ios-list-section";
import { ToolNumberRow } from "../../../../../../components/tools/tool-number-row";
import { ToolSelectRow } from "../../../../../../components/tools/tool-select-row";
import { formatCurrency, getCurrencySymbol } from "../shared/calculator-format";
import { finiteOrZero } from "../shared/finite-or-zero";
import { ResultHero } from "../shared/result-hero";
import { ResultRows } from "../shared/result-rows";
import { convertPay, payPeriods, type PayPeriod } from "./salary";

interface PayConversionPanelProps {
  readonly currency: string;
  readonly locale: string;
  readonly messages: ToolMessages<SalaryCalculatorMessageKey>;
}

const periodLabelKeys = {
  hourly: "Hourly",
  daily: "Daily",
  weekly: "Weekly",
  biweekly: "Every two weeks",
  semimonthly: "Twice a month",
  monthly: "Monthly",
  yearly: "Yearly",
} as const satisfies Record<PayPeriod, SalaryCalculatorMessageKey>;

export function PayConversionPanel({
  currency,
  locale,
  messages,
}: PayConversionPanelProps): React.JSX.Element {
  const [amount, setAmount] = useState(25);
  const [period, setPeriod] = useState<PayPeriod>("hourly");
  const [hoursPerWeek, setHoursPerWeek] = useState(40);
  const [daysPerWeek, setDaysPerWeek] = useState(5);
  const [weeksPerYear, setWeeksPerYear] = useState(52);
  const pay = convertPay(finiteOrZero(amount), period, {
    hoursPerWeek: finiteOrZero(hoursPerWeek),
    daysPerWeek: finiteOrZero(daysPerWeek),
    weeksPerYear: finiteOrZero(weeksPerYear),
  });

  function money(value: number) {
    return formatCurrency(locale, currency, value);
  }

  const shownPeriod = period === "yearly" ? "hourly" : "yearly";

  return (
    <>
      <IosListSection
        className="px-0"
        footer={messages["Use fewer than 52 paid weeks if your vacation is unpaid."]}
      >
        <ToolNumberRow
          label={messages.Pay}
          value={amount}
          min={0}
          unit={getCurrencySymbol(locale, currency)}
          onChange={setAmount}
        />
        <ToolSelectRow
          label={messages.Per}
          value={period}
          options={payPeriods.map(function createOption(value) {
            return { value, label: messages[periodLabelKeys[value]] };
          })}
          onChange={setPeriod}
        />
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
          label={messages["Paid weeks per year"]}
          value={weeksPerYear}
          min={0}
          max={52}
          onChange={setWeeksPerYear}
        />
      </IosListSection>
      <ResultHero label={messages[periodLabelKeys[shownPeriod]]} value={money(pay[shownPeriod])} />
      <ResultRows
        copyLabel={messages.Copy}
        copiedLabel={messages.Copied}
        rows={payPeriods.map(function describePeriod(value) {
          return [messages[periodLabelKeys[value]], money(pay[value])] as const;
        })}
      />
    </>
  );
}
