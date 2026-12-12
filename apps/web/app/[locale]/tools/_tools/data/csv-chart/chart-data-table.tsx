import type * as React from "react";

import { Text } from "@workspace/ui/components/text";

import { occurrenceKey } from "../../../../../../lib/values";

interface ChartDataTableProps {
  readonly columns: readonly string[];
  readonly heading: string;
  readonly rows: ReadonlyArray<readonly string[]>;
}

export function ChartDataTable({ columns, heading, rows }: ChartDataTableProps): React.JSX.Element {
  const columnKey = occurrenceKey();
  const rowKey = occurrenceKey();
  const columnKeys = columns.map(function keyForColumn(name) {
    return columnKey(name);
  });
  return (
    <details className="group flex flex-col">
      <summary className="cursor-pointer px-5 py-2 text-ios-subheadline font-semibold text-ios-tint outline-none select-none focus-visible:underline">
        {heading}
      </summary>
      <div className="max-h-96 overflow-auto rounded-ios-xl bg-ios-grouped-cell">
        <table className="w-full border-separate border-spacing-0 text-left text-ios-subheadline">
          <thead>
            <tr>
              {columns.map(function renderHeader(column, index) {
                return (
                  <th
                    key={columnKeys[index]}
                    scope="col"
                    className="sticky top-0 border-b border-ios-separator bg-ios-grouped-cell px-3 py-2 font-semibold text-ios-label"
                  >
                    {column}
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody>
            {rows.map(function renderRow(row) {
              return (
                <tr key={rowKey(JSON.stringify(row))}>
                  {row.map(function renderCell(cell, cellIndex) {
                    return (
                      <td
                        key={columnKeys[cellIndex]}
                        className="px-3 py-1.5 text-ios-label tabular-nums"
                      >
                        <Text as="span">{cell}</Text>
                      </td>
                    );
                  })}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </details>
  );
}
