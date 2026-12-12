"use client";
import type * as React from "react";

import type { GrowthYear } from "./investment";
import type { InvestmentPanelProps } from "./investment-panel-props";

import { IosListSection } from "../../../../../../components/ios/ios-list-section";
import { ToolCopyValueRow } from "../../../../../../components/tools/tool-copy-value-row";
import { formatCompactCurrency, formatCurrency } from "../shared/calculator-format";
import { CalculatorTable } from "../shared/calculator-table";
import { roundForCsv } from "../shared/csv";
import { CsvDownloadButton } from "../shared/csv-download-button";
import { ResultHero } from "../shared/result-hero";
import { StackedBarChart } from "../shared/stacked-bar-chart";

interface GrowthResultsProps extends InvestmentPanelProps {
  readonly balanceLabel: string;
  readonly contributionsLabel: string;
  readonly detail?: string;
  readonly interestLabel: string;
  readonly principal: number;
  readonly totalContributions: number;
  readonly totalInterest: number;
  readonly finalBalance: number;
  readonly years: readonly GrowthYear[];
}

export function GrowthResults({
  balanceLabel,
  contributionsLabel,
  currency,
  detail,
  finalBalance,
  interestLabel,
  locale,
  messages,
  principal,
  totalContributions,
  totalInterest,
  years,
}: GrowthResultsProps): React.JSX.Element {
  function money(value: number) {
    return formatCurrency(locale, currency, value);
  }

  const columns = [
    messages.Year,
    messages.Contributions,
    messages.Interest,
    messages["Total interest"],
    messages.Balance,
  ];
  const summaryRows = [
    ...(principal > 0 ? [[messages["Initial investment"], money(principal)] as const] : []),
    [contributionsLabel, money(totalContributions)] as const,
    [interestLabel, money(totalInterest)] as const,
    [balanceLabel, money(finalBalance)] as const,
  ];

  return (
    <>
      <ResultHero label={balanceLabel} value={money(finalBalance)} detail={detail} />
      <IosListSection className="px-0">
        {summaryRows.map(function renderSummary([label, value]) {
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
      {years.length > 0 ? (
        <>
          <StackedBarChart
            heading={messages["Growth by year"]}
            categories={years.map(function labelYear(row) {
              return String(row.year);
            })}
            series={[
              ...(principal > 0
                ? [
                    {
                      label: messages["Initial investment"],
                      tone: "purple" as const,
                      values: years.map(function principalOfYear() {
                        return principal;
                      }),
                    },
                  ]
                : []),
              {
                label: contributionsLabel,
                tone: "blue",
                values: years.map(function contributionsOfYear(row) {
                  return row.totalContributions;
                }),
              },
              {
                label: interestLabel,
                tone: "green",
                values: years.map(function interestOfYear(row) {
                  return row.totalInterest;
                }),
              },
            ]}
            formatValue={function formatAxisValue(value) {
              return formatCompactCurrency(locale, currency, value);
            }}
          />
          <CalculatorTable
            heading={messages["Year-by-year"]}
            action={
              <CsvDownloadButton
                label={messages["Export CSV"]}
                fileName="investment-growth.csv"
                rows={function buildCsvRows() {
                  return [
                    columns,
                    ...years.map(function toCsvRow(row) {
                      return [
                        row.year,
                        roundForCsv(row.contributions),
                        roundForCsv(row.interest),
                        roundForCsv(row.totalInterest),
                        roundForCsv(row.balance),
                      ];
                    }),
                  ];
                }}
              />
            }
            columns={columns}
            rows={years.map(function describeYear(row) {
              return [
                String(row.year),
                money(row.contributions),
                money(row.interest),
                money(row.totalInterest),
                money(row.balance),
              ];
            })}
          />
        </>
      ) : null}
    </>
  );
}
