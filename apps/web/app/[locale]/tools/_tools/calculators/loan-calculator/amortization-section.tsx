"use client";
import type * as React from "react";

import { useState } from "react";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { AmortizationRow, YearlyAmortizationRow } from "./loan";
import type { LoanCalculatorMessageKey } from "./loan-calculator-messages";

import { IosSegmentedControl } from "../../../../../../components/ios/ios-segmented-control";
import { formatMessage } from "../../../../../../components/tools/tool-messages";
import { toDateKey } from "../../utilities/shared/use-today";
import { formatCurrency } from "../shared/calculator-format";
import { CalculatorTable } from "../shared/calculator-table";
import { roundForCsv } from "../shared/csv";
import { CsvDownloadButton } from "../shared/csv-download-button";

function dateKeyOf(date: Date | null) {
  return date ? toDateKey(date) : "";
}

interface AmortizationSectionProps {
  readonly currency: string;
  readonly formatDate: (date: Date | null) => string;
  readonly getDate: (period: number) => Date | null;
  readonly locale: string;
  readonly messages: ToolMessages<LoanCalculatorMessageKey>;
  readonly rows: readonly AmortizationRow[];
  readonly showPmi: boolean;
  readonly years: readonly YearlyAmortizationRow[];
}

type ScheduleView = "payments" | "yearly";

const maxRenderedPayments = 360;

export function AmortizationSection<Props extends AmortizationSectionProps>({
  currency,
  formatDate,
  getDate,
  locale,
  messages,
  rows,
  showPmi,
  years,
}: Readonly<Props>): React.JSX.Element {
  const [view, setView] = useState<ScheduleView>("yearly");

  function money(value: number) {
    return formatCurrency(locale, currency, value);
  }

  const pmiColumn = showPmi ? [messages["Mortgage insurance"]] : [];
  const paymentColumns = [
    "#",
    messages.Date,
    messages.Payment,
    messages.Principal,
    messages.Interest,
    ...pmiColumn,
    messages.Balance,
  ];
  const yearlyColumns = [
    messages.Year,
    messages.Principal,
    messages.Interest,
    ...pmiColumn,
    messages.Balance,
  ];

  function paymentCsvRows() {
    return [
      paymentColumns,
      ...rows.map(function toCsvRow(row) {
        return [
          row.period,
          dateKeyOf(getDate(row.period)),
          roundForCsv(row.payment),
          roundForCsv(row.principal),
          roundForCsv(row.interest),
          ...(showPmi ? [roundForCsv(row.pmi)] : []),
          roundForCsv(row.balance),
        ];
      }),
    ];
  }

  function yearlyCsvRows() {
    return [
      yearlyColumns,
      ...years.map(function toCsvRow<RowType extends YearlyAmortizationRow>(
        row: Readonly<RowType>,
      ) {
        return [
          row.year,
          roundForCsv(row.principal),
          roundForCsv(row.interest),
          ...(showPmi ? [roundForCsv(row.pmi)] : []),
          roundForCsv(row.balance),
        ];
      }),
    ];
  }

  return (
    <>
      <IosSegmentedControl
        label={messages.Schedule}
        value={view}
        options={[
          { value: "yearly", label: messages.Yearly },
          { value: "payments", label: messages.Payments },
        ]}
        onChange={setView}
      />
      {view === "yearly" ? (
        <CalculatorTable
          heading={messages["Amortization schedule"]}
          action={
            <CsvDownloadButton
              label={messages["Export CSV"]}
              fileName="amortization-yearly.csv"
              rows={yearlyCsvRows}
            />
          }
          columns={yearlyColumns}
          rows={years.map(function describeYear<RowType extends YearlyAmortizationRow>(
            row: Readonly<RowType>,
          ) {
            return [
              String(row.year),
              money(row.principal),
              money(row.interest),
              ...(showPmi ? [money(row.pmi)] : []),
              money(row.balance),
            ];
          })}
        />
      ) : (
        <CalculatorTable
          heading={messages["Amortization schedule"]}
          action={
            <CsvDownloadButton
              label={messages["Export CSV"]}
              fileName="amortization-payments.csv"
              rows={paymentCsvRows}
            />
          }
          columns={paymentColumns}
          rows={rows.slice(0, maxRenderedPayments).map(function describePayment(row) {
            const cells = [
              String(row.period),
              formatDate(getDate(row.period)),
              money(row.payment),
              money(row.principal),
              money(row.interest),
            ];
            if (showPmi) cells.push(money(row.pmi));
            cells.push(money(row.balance));
            return cells;
          })}
          footer={
            rows.length > maxRenderedPayments
              ? formatMessage(
                  messages[
                    "Showing the first {count} payments. Export the CSV for the full schedule."
                  ],
                  { count: maxRenderedPayments },
                )
              : undefined
          }
        />
      )}
    </>
  );
}
