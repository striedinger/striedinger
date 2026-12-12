import type * as React from "react";

import { Text } from "@workspace/ui/components/text";
import { cn } from "@workspace/ui/lib/utils";

interface SizeBar {
  readonly colorClassName: string;
  readonly detail: string;
  readonly key: string;
  readonly label: string;
  readonly size: number;
}

interface SizeBarListProps {
  readonly bars: readonly SizeBar[];
  readonly formatSize: (size: number) => string;
}

export function SizeBarList({ bars, formatSize }: SizeBarListProps): React.JSX.Element {
  const largest = Math.max(
    1,
    ...bars.map(function selectSize(bar) {
      return bar.size;
    }),
  );

  return (
    <ul className="m-0 flex list-none flex-col gap-3 rounded-ios-xl bg-ios-grouped-cell p-4">
      {bars.map(function renderBar(bar) {
        return (
          <li key={bar.key} className="flex flex-col gap-1">
            <span className="flex items-baseline justify-between gap-3">
              <Text
                as="span"
                numberOfLines={1}
                className="min-w-0 text-ios-subheadline text-ios-label"
              >
                {bar.label}
              </Text>
              <Text
                as="span"
                className="shrink-0 text-ios-footnote text-ios-secondary-label tabular-nums"
              >
                {bar.detail} · {formatSize(bar.size)}
              </Text>
            </span>
            <span aria-hidden="true" className="h-2 overflow-hidden rounded-full bg-ios-fill">
              <span
                className={cn("block h-full rounded-full", bar.colorClassName)}
                style={{ width: `${Math.max(0.5, (bar.size / largest) * 100)}%` }}
              />
            </span>
          </li>
        );
      })}
    </ul>
  );
}
