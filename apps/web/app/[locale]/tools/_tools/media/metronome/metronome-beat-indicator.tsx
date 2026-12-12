import type * as React from "react";

import { cn } from "@workspace/ui/lib/utils";

import type { TickKind } from "./metronome-schedule";

import { occurrenceKey } from "../../../../../../lib/values";

interface MetronomeBeatIndicatorProps {
  readonly accents: readonly TickKind[];
  readonly currentBeat: number | null;
  readonly label: string;
}

export function MetronomeBeatIndicator({
  accents,
  currentBeat,
  label,
}: MetronomeBeatIndicatorProps): React.JSX.Element {
  const nextKey = occurrenceKey();
  return (
    <figure
      aria-label={label}
      className="flex flex-wrap items-center justify-center gap-3 px-4 py-2"
    >
      {accents.map(function renderBeat(kind, beat) {
        const isCurrent = beat === currentBeat;
        return (
          <span
            key={nextKey(kind)}
            className={cn(
              "rounded-full transition-transform duration-75 motion-reduce:transition-none",
              kind === "accent" ? "size-6" : kind === "secondary" ? "size-5.5" : "size-5",
              isCurrent
                ? kind === "accent"
                  ? "scale-125 bg-ios-orange"
                  : "scale-125 bg-ios-tint"
                : "bg-ios-tertiary-fill",
            )}
          />
        );
      })}
    </figure>
  );
}
