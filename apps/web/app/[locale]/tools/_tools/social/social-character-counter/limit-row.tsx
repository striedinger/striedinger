import type * as React from "react";

import { Text } from "@workspace/ui/components/text";
import { cn } from "@workspace/ui/lib/utils";

interface LimitRowProps {
  readonly details: readonly { readonly isOver: boolean; readonly text: string }[];
  readonly label: string;
  readonly length: number;
  readonly limit: number;
  readonly progressLabel: string;
  readonly remainingLabel: string;
}

export function LimitRow({
  details,
  label,
  length,
  limit,
  progressLabel,
  remainingLabel,
}: LimitRowProps): React.JSX.Element {
  const ratio = limit === 0 ? 0 : length / limit;
  const tone = ratio > 1 ? "red" : ratio > 0.9 ? "orange" : "green";

  return (
    <li className="relative flex flex-col gap-1.5 px-4 py-2.5 not-last:after:absolute not-last:after:right-0 not-last:after:bottom-0 not-last:after:left-4 not-last:after:h-px not-last:after:scale-y-50 not-last:after:bg-ios-separator">
      <span className="flex items-baseline justify-between gap-3">
        <Text as="span" className="text-ios-body text-ios-label">
          {label}
        </Text>
        <Text
          as="span"
          className={cn(
            "shrink-0 text-ios-footnote tabular-nums",
            tone === "red" ? "font-semibold text-ios-red" : "text-ios-secondary-label",
          )}
        >
          {progressLabel} · {remainingLabel}
        </Text>
      </span>
      <span className="h-1.5 overflow-hidden rounded-full bg-ios-fill">
        <meter
          className="sr-only"
          aria-label={label}
          aria-valuetext={`${progressLabel}, ${remainingLabel}`}
          min={0}
          max={limit}
          value={Math.min(length, limit)}
        />
        <span
          className={cn(
            "block h-full rounded-full transition-[width] duration-200 motion-reduce:transition-none",
            tone === "red" ? "bg-ios-red" : tone === "orange" ? "bg-ios-orange" : "bg-ios-green",
          )}
          style={{ width: `${Math.min(100, ratio * 100)}%` }}
        />
      </span>
      {details.map(function renderDetail(detail) {
        return (
          <Text
            key={detail.text}
            as="span"
            className={cn(
              "text-ios-footnote tabular-nums",
              detail.isOver ? "text-ios-red" : "text-ios-secondary-label",
            )}
          >
            {detail.text}
          </Text>
        );
      })}
    </li>
  );
}
