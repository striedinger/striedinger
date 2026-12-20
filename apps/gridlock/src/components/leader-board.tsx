import type * as React from "react";

import { cn } from "@workspace/ui/lib/utils";

import type { LeaderRow } from "../engine/hud-state";
import type { GridlockLabels } from "./types";

import { glassClassName } from "./surface-styles";

interface LeaderBoardProps {
  readonly labels: GridlockLabels;
  readonly leaders: readonly LeaderRow[];
}

export function LeaderBoard({ labels, leaders }: LeaderBoardProps): React.JSX.Element | null {
  if (leaders.length === 0) return null;
  return (
    <section
      aria-label={labels.topDrivers}
      className={cn(
        glassClassName,
        "flex w-36 flex-col gap-0.5 rounded-ios-md px-3 py-2 text-ios-label max-sm:hidden",
      )}
    >
      <h2 className="text-ios-caption2 font-semibold tracking-wide text-ios-secondary-label uppercase">
        {labels.topDrivers}
      </h2>
      <ol className="flex flex-col gap-0.5">
        {leaders.map(function renderLeader(leader) {
          return (
            <li
              key={leader.id}
              className={cn(
                "flex items-center justify-between gap-2 text-ios-caption1",
                leader.isPlayer && "font-bold text-ios-tint",
              )}
            >
              <span className="truncate">{leader.isPlayer ? labels.you : leader.name}</span>
              <span className="font-semibold tabular-nums">{leader.score}</span>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
