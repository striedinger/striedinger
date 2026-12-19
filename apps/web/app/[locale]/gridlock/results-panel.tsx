import type * as React from "react";

import { cn } from "@workspace/ui/lib/utils";

import type { ResultRow } from "./engine/hud-state";
import type { GridlockLabels } from "./types";

import { iosFilledButtonClassName } from "../../../components/ios/ios-button-styles";
import { iosStrongGlassClassName } from "../../../components/ios/ios-glass";
import { racers } from "./engine/characters";
import { formatRaceTime } from "./race-time";

interface ResultsPanelProps {
  readonly labels: GridlockLabels;
  readonly nextRaceSeconds: number | null;
  readonly onLeave: () => void;
  readonly onRaceAgain: (() => void) | null;
  readonly results: readonly ResultRow[];
}

export function ResultsPanel({
  labels,
  nextRaceSeconds,
  onLeave,
  onRaceAgain,
  results,
}: ResultsPanelProps): React.JSX.Element {
  return (
    <div className="absolute inset-0 flex items-center justify-center bg-black/35 p-4">
      <section
        aria-labelledby="gridlock-results-title"
        className={cn(
          iosStrongGlassClassName,
          "flex max-h-full w-full max-w-md flex-col gap-4 overflow-hidden rounded-ios-2xl p-5 text-ios-label",
        )}
      >
        <h2 id="gridlock-results-title" className="text-ios-title2 font-bold">
          {labels.results}
        </h2>
        <ol className="flex min-h-0 flex-col gap-1 overflow-y-auto">
          {results.map(function renderRow(row) {
            return (
              <li
                key={row.id}
                className={cn(
                  "grid grid-cols-[2rem_1fr_auto] items-center gap-2 rounded-ios-md px-3 py-2 text-ios-body",
                  row.isPlayer ? "bg-ios-tint text-white" : "bg-ios-tertiary-fill",
                )}
              >
                <span className="font-black italic tabular-nums">{row.place}</span>
                <span className="min-w-0 truncate font-semibold">
                  {row.name}
                  <span
                    className={cn(
                      "ml-2 text-ios-footnote",
                      row.isPlayer ? "text-white/80" : "text-ios-secondary-label",
                    )}
                  >
                    {row.isPlayer ? labels.you : (racers[row.racerIndex]?.name ?? "")}
                  </span>
                </span>
                <span className="text-ios-subheadline tabular-nums">
                  {row.time === null ? labels.didNotFinish : formatRaceTime(row.time)}
                </span>
              </li>
            );
          })}
        </ol>
        {nextRaceSeconds === null ? null : (
          <p className="text-center text-ios-subheadline text-ios-secondary-label tabular-nums">
            {labels.nextRace.replace("{seconds}", String(nextRaceSeconds))}
          </p>
        )}
        <div className="flex gap-3">
          {onRaceAgain === null ? null : (
            <button
              type="button"
              className={cn(iosFilledButtonClassName, "flex-1")}
              onClick={onRaceAgain}
            >
              {labels.raceAgain}
            </button>
          )}
          <button
            type="button"
            className="flex h-12.5 flex-1 items-center justify-center rounded-full bg-ios-fill px-6 text-ios-body font-semibold text-ios-tint active:opacity-70"
            onClick={onLeave}
          >
            {labels.mainMenu}
          </button>
        </div>
      </section>
    </div>
  );
}
