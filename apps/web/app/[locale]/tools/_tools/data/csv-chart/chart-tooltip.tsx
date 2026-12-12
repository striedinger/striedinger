import type * as React from "react";

import { Text } from "@workspace/ui/components/text";

export interface ChartTooltipRow {
  readonly color: string;
  readonly name: string;
  readonly value: string;
}

interface ChartTooltipProps {
  readonly containerWidth: number;
  readonly rows: readonly ChartTooltipRow[];
  readonly title: string;
  readonly x: number;
  readonly y: number;
}

const tooltipWidth = 208;

export function ChartTooltip({
  containerWidth,
  rows,
  title,
  x,
  y,
}: ChartTooltipProps): React.JSX.Element {
  const left = x + 12 + tooltipWidth > containerWidth ? Math.max(0, x - 12 - tooltipWidth) : x + 12;

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute z-10 flex w-52 flex-col gap-1 rounded-ios-md bg-ios-grouped-cell px-3 py-2 shadow-ios-floating"
      style={{ left, top: Math.max(0, y) }}
    >
      <Text as="span" className="truncate text-ios-footnote font-semibold text-ios-label">
        {title}
      </Text>
      {rows.map(function renderRow(row) {
        return (
          <span key={row.name} className="flex items-center gap-2 text-ios-footnote">
            <span
              aria-hidden="true"
              className="size-2.5 shrink-0 rounded-full"
              style={{ backgroundColor: row.color }}
            />
            <span className="min-w-0 flex-1 truncate text-ios-secondary-label">{row.name}</span>
            <span className="shrink-0 text-ios-label tabular-nums">{row.value}</span>
          </span>
        );
      })}
    </div>
  );
}
