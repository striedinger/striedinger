import type { ReactNode } from "react";

import { Text } from "@workspace/ui/components/text";
import { cn } from "@workspace/ui/lib/utils";

import { hasContent } from "../../../../../../components/ios/has-content";

interface CalculatorTableProps {
  /** A control beside the heading, such as a CSV download button. */
  action?: ReactNode;
  columns: readonly string[];
  footer?: ReactNode;
  heading: string;
  /** Rows of formatted cells; the first column is read as the row header. */
  rows: readonly (readonly string[])[];
  /** Highlights a row, such as the best value. */
  highlightedRow?: number;
}

/** A scrollable inset table of calculator results with a sticky header. */
export function CalculatorTable({
  action,
  columns,
  footer,
  heading,
  highlightedRow,
  rows,
}: CalculatorTableProps) {
  return (
    <section className="flex flex-col gap-2">
      <div className="flex min-h-8 items-center justify-between gap-3 px-5">
        <Text as="h2" className="text-ios-subheadline font-semibold text-ios-secondary-label">
          {heading}
        </Text>
        {action}
      </div>
      <div className="max-h-112 overflow-auto rounded-ios-xl bg-ios-grouped-cell">
        <table className="w-full border-collapse text-left">
          <thead className="sticky top-0 bg-ios-grouped-cell">
            <tr>
              {columns.map(function renderColumn(column, index) {
                return (
                  <Text
                    as="th"
                    key={column}
                    scope="col"
                    className={cn(
                      "px-3 py-2 text-ios-caption1 font-semibold whitespace-nowrap text-ios-secondary-label first:pl-4 last:pr-4",
                      index > 0 && "text-right",
                    )}
                  >
                    {column}
                  </Text>
                );
              })}
            </tr>
          </thead>
          <tbody>
            {rows.map(function renderRow(row, rowIndex) {
              return (
                <tr
                  key={row.join("\u001F")}
                  className={cn(
                    "border-t border-ios-separator",
                    rowIndex === highlightedRow && "bg-ios-green/15",
                  )}
                >
                  {row.map(function renderCell(cell, cellIndex) {
                    return (
                      <Text
                        as={cellIndex === 0 ? "th" : "td"}
                        key={columns[cellIndex] ?? cellIndex}
                        scope={cellIndex === 0 ? "row" : undefined}
                        className={cn(
                          "px-3 py-2 text-ios-subheadline whitespace-nowrap text-ios-label tabular-nums first:pl-4 last:pr-4",
                          cellIndex === 0 ? "font-medium" : "text-right",
                        )}
                      >
                        {cell}
                      </Text>
                    );
                  })}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {hasContent(footer) ? (
        <Text className="px-5 text-ios-footnote text-ios-secondary-label">{footer}</Text>
      ) : null}
    </section>
  );
}
