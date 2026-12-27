import type * as React from "react";

import { WarningIcon } from "@workspace/icons/warning-icon";

import type { SubwayMapLabels } from "./types";

interface AlertsPillProps {
  readonly count: number;
  readonly labels: SubwayMapLabels;
  readonly onOpen: () => void;
}

export function AlertsPill<Props extends AlertsPillProps>({
  count,
  labels,
  onOpen,
}: Readonly<Props>): React.JSX.Element | null {
  if (count === 0) return null;
  return (
    <button
      type="button"
      aria-label={`${labels.serviceAlerts}: ${count}`}
      className="pointer-events-auto relative flex h-8 items-center gap-1.5 rounded-full bg-ios-grouped-cell pr-3.5 pl-2.5 text-ios-footnote font-semibold text-ios-label tabular-nums shadow-ios-raised outline-none before:absolute before:inset-x-0 before:-inset-y-1.5 focus-visible:ring-2 focus-visible:ring-ios-tint/50 active:scale-94 motion-safe:transition-transform"
      onClick={onOpen}
    >
      <WarningIcon className="size-4.5 text-ios-orange" />
      {count}
    </button>
  );
}
