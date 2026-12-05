import { cn } from "@workspace/ui/lib/utils";

import type { TickKind } from "./metronome-schedule";

interface MetronomeBeatIndicatorProps {
  accents: readonly TickKind[];
  /** The beat sounding now, or `null` while stopped. */
  currentBeat: number | null;
  label: string;
}

/** A row of dots, one per beat, that lights up in time with the clicks. */
export function MetronomeBeatIndicator({
  accents,
  currentBeat,
  label,
}: MetronomeBeatIndicatorProps) {
  return (
    <div
      role="img"
      aria-label={label}
      className="flex flex-wrap items-center justify-center gap-3 px-4 py-2"
    >
      {accents.map(function renderBeat(kind, beat) {
        const isCurrent = beat === currentBeat;
        return (
          <span
            // oxlint-disable-next-line react/no-array-index-key -- Beats are positions in the bar and never reorder.
            key={beat}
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
    </div>
  );
}
