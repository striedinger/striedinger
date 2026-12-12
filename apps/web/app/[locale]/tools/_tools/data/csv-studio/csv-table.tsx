"use client";
import type * as React from "react";

import { ChevronDownIcon } from "@workspace/icons/chevron-down-icon";
import { ChevronUpIcon } from "@workspace/icons/chevron-up-icon";
import { Text } from "@workspace/ui/components/text";
import { useState } from "react";

import type { StudioColumn, StudioRow, TableView } from "./table-operations";

import { getNumberFormat } from "../../../../../../lib/intl-cache";

interface CsvTableProps {
  readonly columns: readonly StudioColumn[];
  readonly emptyLabel: string;
  readonly label: string;
  readonly locale: string;
  readonly onSortChange: (sort: TableView["sort"]) => void;
  readonly rowLabel: string;
  readonly rows: readonly StudioRow[];
  readonly sort: TableView["sort"];
}

const rowHeight = 36;
const overscanRows = 8;
const initialViewportHeight = 720;

function getNextSort(sort: TableView["sort"], columnId: number): TableView["sort"] {
  if (sort?.columnId !== columnId) return { columnId, direction: "ascending" };
  if (sort.direction === "ascending") return { columnId, direction: "descending" };
  return undefined;
}

export function CsvTable({
  columns,
  emptyLabel,
  label,
  locale,
  onSortChange,
  rowLabel,
  rows,
  sort,
}: CsvTableProps): React.JSX.Element {
  const [viewport, setViewport] = useState({ top: 0, height: initialViewportHeight });
  const numberFormat = getNumberFormat(locale, {});
  const firstIndex = Math.max(0, Math.floor(viewport.top / rowHeight) - overscanRows);
  const lastIndex = Math.min(
    rows.length,
    Math.ceil((viewport.top + viewport.height) / rowHeight) + overscanRows,
  );
  const visibleRows = rows.slice(firstIndex, lastIndex);
  const topSpace = firstIndex * rowHeight;
  const bottomSpace = (rows.length - lastIndex) * rowHeight;

  return (
    <section
      aria-label={label}

      className="max-h-[70svh] min-h-40 overflow-auto rounded-ios-xl bg-ios-grouped-cell outline-none focus-visible:ring-2 focus-visible:ring-ios-tint/50"
      onScroll={function trackScroll<EventType extends React.UIEvent<HTMLElement>>(
        event: Readonly<EventType>,
      ) {
        const { clientHeight, scrollTop } = event.currentTarget;
        setViewport({ top: scrollTop, height: clientHeight });
      }}
    >
      <table
        aria-rowcount={rows.length + 1}
        className="w-max min-w-full border-separate border-spacing-0 text-left text-ios-subheadline"
      >
        <thead>
          <tr aria-rowindex={1}>
            <th
              scope="col"
              className="sticky top-0 left-0 z-20 h-9 border-b border-ios-separator bg-ios-grouped-cell px-3 text-right font-normal text-ios-tertiary-label"
            >
              <span className="sr-only">{rowLabel}</span>
            </th>
            {columns.map(function renderHeader(column) {
              const direction = sort?.columnId === column.id ? sort.direction : undefined;
              return (
                <th
                  key={column.id}
                  scope="col"
                  aria-sort={direction ?? "none"}
                  className="sticky top-0 z-10 h-9 border-b border-ios-separator bg-ios-grouped-cell p-0 font-semibold text-ios-label"
                >
                  <button
                    type="button"
                    className="flex h-9 w-full max-w-64 items-center gap-1 px-3 text-left outline-none focus-visible:bg-ios-fill [&_svg]:size-3.5 [&_svg]:shrink-0 [&_svg]:text-ios-tint"
                    onClick={function toggleSort() {
                      onSortChange(getNextSort(sort, column.id));
                    }}
                  >
                    <span className="truncate">{column.name}</span>
                    {direction === "ascending" ? <ChevronUpIcon aria-hidden="true" /> : null}
                    {direction === "descending" ? <ChevronDownIcon aria-hidden="true" /> : null}
                  </button>
                </th>
              );
            })}
          </tr>
        </thead>
        <tbody>
          {topSpace > 0 ? (
            <tr aria-hidden="true" style={{ height: topSpace }}>
              <td colSpan={columns.length + 1} aria-hidden="true">
                {""}
              </td>
            </tr>
          ) : null}
          {visibleRows.map(function renderRow(row, offset) {
            const position = firstIndex + offset + 1;
            return (
              <tr key={row.id} aria-rowindex={position + 1} className="h-9 even:bg-ios-fill/40">
                <th
                  scope="row"
                  className="sticky left-0 bg-ios-grouped-cell px-3 text-right font-normal text-ios-tertiary-label tabular-nums"
                >
                  {numberFormat.format(position)}
                </th>
                {columns.map(function renderCell(column, columnIndex) {
                  const cell = row.cells[columnIndex] ?? "";
                  return (
                    <td
                      key={column.id}
                      title={cell.length > 40 ? cell : undefined}
                      className="max-w-64 truncate px-3 text-ios-label"
                    >
                      {cell}
                    </td>
                  );
                })}
              </tr>
            );
          })}
          {bottomSpace > 0 ? (
            <tr aria-hidden="true" style={{ height: bottomSpace }}>
              <td colSpan={columns.length + 1} aria-hidden="true">
                {""}
              </td>
            </tr>
          ) : null}
        </tbody>
      </table>
      {rows.length === 0 ? (
        <Text className="px-5 py-6 text-center text-ios-subheadline text-ios-secondary-label">
          {emptyLabel}
        </Text>
      ) : null}
    </section>
  );
}
