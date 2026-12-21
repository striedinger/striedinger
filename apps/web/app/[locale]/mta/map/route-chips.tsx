"use client";
import type * as React from "react";

import { cn } from "@workspace/ui/lib/utils";

import type { SubwayMapLabels } from "./types";

import { TrainIcon } from "../train-icon";

interface RouteChipsProps {
  readonly labels: SubwayMapLabels;
  readonly routes: readonly string[];
  readonly selectedRoute: string | null;
  readonly onSelectRoute: (route: string | null) => void;
}

const chipClassName =
  "flex h-8 shrink-0 items-center gap-1.5 rounded-full bg-ios-grouped-cell text-ios-footnote font-medium text-ios-label shadow-ios-raised outline-none hover:brightness-[0.97] focus-visible:ring-2 focus-visible:ring-ios-tint/50 active:scale-95 motion-safe:transition-transform dark:hover:brightness-110";

export function RouteChips<Props extends RouteChipsProps>({
  labels,
  routes,
  selectedRoute,
  onSelectRoute,
}: Readonly<Props>): React.JSX.Element {
  return (
    <fieldset
      aria-label={labels.allLines}
      className="pointer-events-auto -mx-3 flex scrollbar-none gap-2 overflow-x-auto overscroll-x-contain px-3 py-1.5 sm:mx-0 sm:min-w-0 sm:flex-1 sm:px-1 [&::-webkit-scrollbar]:hidden"
    >
      <button
        type="button"
        aria-pressed={selectedRoute === null}
        className={cn(
          chipClassName,
          "px-3.5",
          selectedRoute === null && "bg-ios-tint text-white dark:text-black",
        )}
        onClick={function showAllLines() {
          onSelectRoute(null);
        }}
      >
        {labels.allLines}
      </button>
      {routes.map(function renderRouteChip(route) {
        const isSelected = route === selectedRoute;
        return (
          <button
            key={route}
            type="button"
            aria-label={`${labels.showLine} ${route}`}
            aria-pressed={isSelected}
            className={cn(chipClassName, "pr-1 pl-1", isSelected && "ring-2 ring-ios-tint")}
            onClick={function selectRoute() {
              onSelectRoute(isSelected ? null : route);
            }}
          >
            <TrainIcon route={route} size="small" />
          </button>
        );
      })}
    </fieldset>
  );
}
