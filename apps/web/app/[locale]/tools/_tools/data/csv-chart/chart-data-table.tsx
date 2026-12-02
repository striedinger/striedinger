import { Text } from "@workspace/ui/components/text";

interface ChartDataTableProps {
  columns: readonly string[];
  heading: string;
  rows: ReadonlyArray<readonly string[]>;
}

/** The chart's numbers as a table, for reading exact values and for assistive technology. */
export function ChartDataTable({ columns, heading, rows }: ChartDataTableProps) {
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
                    // oxlint-disable-next-line react/no-array-index-key -- column names can repeat
                    key={index}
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
            {rows.map(function renderRow(row, rowIndex) {
              return (
                // oxlint-disable-next-line react/no-array-index-key -- rows keep the chart's order and never reorder
                <tr key={rowIndex}>
                  {row.map(function renderCell(cell, cellIndex) {
                    return (
                      <td
                        // oxlint-disable-next-line react/no-array-index-key -- cells are fixed column positions
                        key={cellIndex}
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
