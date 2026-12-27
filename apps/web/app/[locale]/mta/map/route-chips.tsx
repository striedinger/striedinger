"use client";
import type * as React from "react";

import { cn } from "@workspace/ui/lib/utils";

import type { SubwayMapLabels } from "./types";

import { TrainIcon } from "../train-icon";

interface RouteChipsProps {
  readonly labels: SubwayMapLabels;
  readonly disruptedRoutes: ReadonlySet<string>;
  readonly routes: readonly string[];
  readonly selectedRoute: string | null;
  readonly onSelectRoute: (route: string | null) => void;
}

const chipClassName =
  "flex h-8 shrink-0 items-center gap-1.5 rounded-full bg-ios-grouped-cell text-ios-footnote font-medium text-ios-label shadow-ios-raised outline-none focus-visible:ring-2 focus-visible:ring-ios-tint/50 relative before:absolute before:-inset-y-1.5 before:inset-x-0 active:scale-94 motion-safe:transition-transform";

export function RouteChips<Props extends RouteChipsProps>({
  labels,
  disruptedRoutes,
  routes,
  selectedRoute,
  onSelectRoute,
}: Readonly<Props>): React.JSX.Element {
  return (
    <fieldset
      aria-label={labels.allLines}
      className="pointer-events-auto -mx-3 flex scrollbar-none gap-2 overflow-x-auto overscroll-x-contain px-3 py-1.5 sm:-mx-1 sm:px-1 [&::-webkit-scrollbar]:hidden"
    >
      <button
        type="button"
        aria-pressed={selectedRoute === null}
        className={cn(
          chipClassName,
          "px-3.5",
          selectedRoute === null && "bg-ios-tint text-(--ios-on-tint)",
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
            aria-label={`${labels.showLine} ${route}${disruptedRoutes.has(route) ? `, ${labels.serviceAlerts}` : ""}`}
            aria-pressed={isSelected}
            className={cn(chipClassName, "pr-1 pl-1", isSelected && "ring-2 ring-ios-tint")}
            onClick={function selectRoute() {
              onSelectRoute(isSelected ? null : route);
            }}
          >
            <TrainIcon route={route} size="small" />
            {disruptedRoutes.has(route) ? (
              <span
                aria-hidden="true"
                className="absolute -top-0.5 -right-0.5 size-3 rounded-full border-2 border-ios-grouped-cell bg-ios-orange"
              />
            ) : null}
          </button>
        );
      })}
    </fieldset>
  );
}
