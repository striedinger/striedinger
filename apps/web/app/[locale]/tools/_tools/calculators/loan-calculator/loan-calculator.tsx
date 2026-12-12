"use client";
import type * as React from "react";

import { useState } from "react";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { LoanCalculatorMessageKey } from "./loan-calculator-messages";

import { IosListSection } from "../../../../../../components/ios/ios-list-section";
import { IosSegmentedControl } from "../../../../../../components/ios/ios-segmented-control";
import { ToolCopyValueRow } from "../../../../../../components/tools/tool-copy-value-row";
import { ToolNumberRow } from "../../../../../../components/tools/tool-number-row";
import { ToolSelectRow } from "../../../../../../components/tools/tool-select-row";
import { ToolTextInputRow } from "../../../../../../components/tools/tool-text-input-row";
import { getDateTimeFormat } from "../../../../../../lib/intl-cache";
import { hasText, ownKeys } from "../../../../../../lib/values";
import { useTodayIso } from "../../utilities/shared/use-today";
import {
  formatCompactCurrency,
  formatCurrency,
  formatMonthsDuration,
  getCurrencySymbol,
  getDefaultCurrency,
} from "../shared/calculator-format";
import { CurrencySelectRow } from "../shared/currency-select-row";
import { finiteOrZero } from "../shared/finite-or-zero";
import { LineChart } from "../shared/line-chart";
import { ResultHero } from "../shared/result-hero";
import { AmortizationSection } from "./amortization-section";
import {
  amortize,
  paymentDate,
  periodsPerYear,
  summarizeByYear,
  type PaymentFrequency,
} from "./loan";

interface LoanCalculatorProps {
  readonly locale: string;
  readonly messages: ToolMessages<LoanCalculatorMessageKey>;
}

type LoanKind = "loan" | "mortgage";

const pmiLoanToValueLimit = 0.8;

export function LoanCalculator({ locale, messages }: LoanCalculatorProps): React.JSX.Element {
  const today = useTodayIso();
  const [kind, setKind] = useState<LoanKind>("loan");
  const [currency, setCurrency] = useState(getDefaultCurrency(locale));
  const [loanAmount, setLoanAmount] = useState(25_000);
  const [homePrice, setHomePrice] = useState(400_000);
  const [downPaymentPercent, setDownPaymentPercent] = useState(20);
  const [ratePercent, setRatePercent] = useState(6.5);
  const [termYears, setTermYears] = useState(5);
  const [termMonths, setTermMonths] = useState(0);
  const [frequency, setFrequency] = useState<PaymentFrequency>("monthly");
  const [firstPaymentKey, setFirstPaymentKey] = useState("");
  const [extraPayment, setExtraPayment] = useState(0);
  const [propertyTaxPercent, setPropertyTaxPercent] = useState(1.1);
  const [insurancePerYear, setInsurancePerYear] = useState(1500);
  const [pmiPercent, setPmiPercent] = useState(0.5);
  const [hoaPerMonth, setHoaPerMonth] = useState(0);

  const isMortgage = kind === "mortgage";
  const perYear = periodsPerYear[frequency];
  const principal = isMortgage ? homePrice * (1 - downPaymentPercent / 100) : loanAmount;
  const needsPmi = isMortgage && principal > homePrice * pmiLoanToValueLimit;
  const termPeriods = Math.round(
    (finiteOrZero(termYears) + finiteOrZero(termMonths) / 12) * perYear,
  );
  const loanInput = {
    principal,
    annualRatePercent: finiteOrZero(ratePercent),
    termPeriods,
    perYear,
    pmiPerPeriod: needsPmi ? (principal * finiteOrZero(pmiPercent)) / 100 / perYear : 0,
    pmiUntilBalance: homePrice * pmiLoanToValueLimit,
  };
  const schedule = amortize({ ...loanInput, extraPayment: finiteOrZero(extraPayment) });
  const regularSchedule = extraPayment > 0 ? amortize({ ...loanInput, extraPayment: 0 }) : schedule;
  const years = summarizeByYear(schedule.rows, perYear);
  const hasSchedule = schedule.rows.length > 0;

  const escrowPerPeriod = isMortgage
    ? ((homePrice * finiteOrZero(propertyTaxPercent)) / 100 + finiteOrZero(insurancePerYear)) /
        perYear +
      (finiteOrZero(hoaPerMonth) * 12) / perYear
    : 0;
  const firstPmi = schedule.rows[0]?.pmi ?? 0;
  const paymentWithExtra = schedule.payment + Math.max(0, finiteOrZero(extraPayment));
  const totalPerPeriod = paymentWithExtra + escrowPerPeriod + firstPmi;

  const firstPaymentDate = parseDateKey(firstPaymentKey || today);
  const dateFormat = getDateTimeFormat(
    locale,
    frequency === "monthly" ? { year: "numeric", month: "short" } : { dateStyle: "medium" },
  );

  function formatDate(date: Date | null) {
    return date ? dateFormat.format(date) : "—";
  }

  function getDate(period: number) {
    return firstPaymentDate ? paymentDate(firstPaymentDate, period, frequency) : null;
  }

  function money(value: number) {
    return formatCurrency(locale, currency, value);
  }

  const frequencyLabels = {
    monthly: messages.Monthly,
    biweekly: messages["Every two weeks"],
    weekly: messages.Weekly,
  } as const;
  const periodsSaved = regularSchedule.rows.length - schedule.rows.length;
  const currencySymbol = getCurrencySymbol(locale, currency);

  const resultRows: (readonly [string, string])[] = [
    [messages["Loan amount"], money(principal)],
    [messages["Principal and interest"], money(paymentWithExtra)],
  ];
  if (isMortgage) {
    resultRows.push(
      [
        messages["Property tax"],
        money((homePrice * finiteOrZero(propertyTaxPercent)) / 100 / perYear),
      ],
      [messages["Home insurance"], money(finiteOrZero(insurancePerYear) / perYear)],
    );
    if (needsPmi) resultRows.push([messages["Mortgage insurance"], money(firstPmi)]);
    if (hoaPerMonth > 0)
      resultRows.push([messages["HOA fees"], money((finiteOrZero(hoaPerMonth) * 12) / perYear)]);
  }
  resultRows.push(
    [messages["Total interest"], money(schedule.totalInterest)],
    [messages["Total paid"], money(schedule.totalPaid + schedule.totalPmi)],
    [messages["Number of payments"], String(schedule.rows.length)],
  );
  const lastRow = schedule.rows.at(-1);
  if (lastRow && firstPaymentDate) {
    resultRows.push([messages["Payoff date"], formatDate(getDate(lastRow.period))]);
  }
  if (extraPayment > 0 && periodsSaved > 0) {
    resultRows.push(
      [messages["Interest saved"], money(regularSchedule.totalInterest - schedule.totalInterest)],
      [messages["Time saved"], formatMonthsDuration(locale, (periodsSaved * 12) / perYear)],
    );
  }

  return (
    <>
      <IosSegmentedControl
        label={messages.Loan}
        value={kind}
        options={[
          { value: "loan", label: messages.Loan },
          { value: "mortgage", label: messages.Mortgage },
        ]}
        onChange={setKind}
      />
      <IosListSection className="px-0">
        <CurrencySelectRow
          label={messages.Currency}
          locale={locale}
          value={currency}
          onChange={setCurrency}
        />
        {isMortgage ? (
          <>
            <ToolNumberRow
              label={messages["Home price"]}
              value={homePrice}
              min={0}
              unit={currencySymbol}
              onChange={setHomePrice}
            />
            <ToolNumberRow
              label={messages["Down payment"]}
              value={downPaymentPercent}
              min={0}
              max={100}
              unit="%"
              onChange={setDownPaymentPercent}
            />
          </>
        ) : (
          <ToolNumberRow
            label={messages["Loan amount"]}
            value={loanAmount}
            min={0}
            unit={currencySymbol}
            onChange={setLoanAmount}
          />
        )}
        <ToolNumberRow
          label={messages["Interest rate"]}
          value={ratePercent}
          min={0}
          unit="%"
          onChange={setRatePercent}
        />
        <ToolNumberRow
          label={messages.Years}
          value={termYears}
          min={0}
          step={1}
          onChange={setTermYears}
        />
        <ToolNumberRow
          label={messages.Months}
          value={termMonths}
          min={0}
          max={11}
          step={1}
          onChange={setTermMonths}
        />
        <ToolSelectRow
          label={messages["Payment frequency"]}
          value={frequency}
          options={ownKeys(frequencyLabels).map(function createOption(value) {
            return { value, label: frequencyLabels[value] };
          })}
          onChange={setFrequency}
        />
        <ToolTextInputRow
          label={messages["First payment"]}
          type="date"
          value={firstPaymentKey || today}
          onChange={setFirstPaymentKey}
        />
        <ToolNumberRow
          label={messages["Extra payment per period"]}
          value={extraPayment}
          min={0}
          unit={currencySymbol}
          onChange={setExtraPayment}
        />
      </IosListSection>
      {isMortgage ? (
        <IosListSection
          className="px-0"
          footer={
            needsPmi
              ? messages[
                  "Mortgage insurance stops once the balance falls to 80% of the home price."
                ]
              : undefined
          }
        >
          <ToolNumberRow
            label={messages["Property tax per year"]}
            value={propertyTaxPercent}
            min={0}
            unit="%"
            onChange={setPropertyTaxPercent}
          />
          <ToolNumberRow
            label={messages["Home insurance per year"]}
            value={insurancePerYear}
            min={0}
            unit={currencySymbol}
            onChange={setInsurancePerYear}
          />
          {needsPmi ? (
            <ToolNumberRow
              label={messages["Mortgage insurance (PMI) per year"]}
              value={pmiPercent}
              min={0}
              unit="%"
              onChange={setPmiPercent}
            />
          ) : null}
          <ToolNumberRow
            label={messages["HOA fees per month"]}
            value={hoaPerMonth}
            min={0}
            unit={currencySymbol}
            onChange={setHoaPerMonth}
          />
        </IosListSection>
      ) : null}
      <ResultHero
        label={`${messages.Payment} · ${frequencyLabels[frequency]}`}
        value={
          hasSchedule ? money(totalPerPeriod) : messages["Enter a loan amount, rate, and term."]
        }
        detail={
          hasSchedule
            ? `M = P × r ÷ (1 − (1 + r)⁻ⁿ) · ${messages["r is the interest rate per payment and n is the number of payments."]}`
            : undefined
        }
      />
      {hasSchedule ? (
        <>
          <IosListSection className="px-0">
            {resultRows.map(function renderResult([label, value]) {
              return (
                <ToolCopyValueRow
                  key={label}
                  label={label}
                  value={value}
                  copyLabel={messages.Copy}
                  copiedLabel={messages.Copied}
                />
              );
            })}
          </IosListSection>
          <LineChart
            heading={messages["Balance by year"]}
            categories={[
              "0",
              ...years.map(function labelYear(row: { readonly year: number }) {
                return String(row.year);
              }),
            ]}
            values={[
              principal,
              ...years.map(function balanceOfYear(row: { readonly balance: number }) {
                return row.balance;
              }),
            ]}
            formatValue={function formatAxisValue(value) {
              return formatCompactCurrency(locale, currency, value);
            }}
          />
          <AmortizationSection
            locale={locale}
            currency={currency}
            messages={messages}
            rows={schedule.rows}
            years={years}
            showPmi={needsPmi}
            formatDate={formatDate}
            getDate={getDate}
          />
        </>
      ) : null}
    </>
  );
}

function parseDateKey(key: string | null) {
  const match = hasText(key) ? /^(\d{4})-(\d{2})-(\d{2})$/u.exec(key) : null;
  if (!match) return null;
  return new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
}
