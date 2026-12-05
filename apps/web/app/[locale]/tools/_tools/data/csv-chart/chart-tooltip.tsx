import { Text } from "@workspace/ui/components/text";

export interface ChartTooltipRow {
  color: string;
  name: string;
  value: string;
}

interface ChartTooltipProps {
  containerWidth: number;
  rows: readonly ChartTooltipRow[];
  title: string;
  /** The pointer or mark position the tooltip sits beside, in pixels from the chart's corner. */
  x: number;
  y: number;
}

const tooltipWidth = 208;

/** The floating card that names the hovered or focused mark and lists its values. */
export function ChartTooltip({ containerWidth, rows, title, x, y }: ChartTooltipProps) {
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
