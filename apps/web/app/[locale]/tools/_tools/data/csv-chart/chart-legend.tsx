import type { ChartTooltipRow } from "./chart-tooltip";

interface ChartLegendProps {
  items: ReadonlyArray<Pick<ChartTooltipRow, "color" | "name">>;
}

/** Names each series beside its color, so identity never rests on color alone. */
export function ChartLegend({ items }: ChartLegendProps) {
  return (
    <ul className="m-0 flex list-none flex-wrap gap-x-4 gap-y-1 p-0">
      {items.map(function renderItem(item) {
        return (
          <li
            key={item.name}
            className="flex items-center gap-1.5 text-ios-footnote text-ios-secondary-label"
          >
            <span
              aria-hidden="true"
              className="size-2.5 shrink-0 rounded-full"
              style={{ backgroundColor: item.color }}
            />
            {item.name}
          </li>
        );
      })}
    </ul>
  );
}
