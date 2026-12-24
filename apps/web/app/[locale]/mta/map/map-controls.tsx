"use client";
import type { Map as MapLibreMap } from "maplibre-gl";
import type * as React from "react";

import { BusIcon } from "@workspace/icons/bus-icon";
import { CrosshairIcon } from "@workspace/icons/crosshair-icon";
import { MinusIcon } from "@workspace/icons/minus-icon";
import { PlusIcon } from "@workspace/icons/plus-icon";
import { cn } from "@workspace/ui/lib/utils";

import type { SubwayMapLabels } from "./types";

import { useMapTilt } from "./use-map-tilt";

interface MapControlsProps {
  readonly labels: SubwayMapLabels;
  readonly map: MapLibreMap | null;
  readonly areBusesShown: boolean;
  readonly locationState: "idle" | "loading" | "active" | "error";
  readonly onLocate: () => void;
  readonly onToggleBuses: () => void;
}

const controlButtonClassName =
  "flex items-center justify-center text-ios-secondary-label outline-none hover:bg-ios-tertiary-fill hover:text-ios-label focus-visible:ring-2 focus-visible:ring-ios-tint/50 focus-visible:ring-inset disabled:opacity-40 [&_svg]:size-5";

export function MapControls<Props extends MapControlsProps>({
  labels,
  map,
  areBusesShown,
  locationState,
  onLocate,
  onToggleBuses,
}: Readonly<Props>): React.JSX.Element {
  const isTilted = useMapTilt(map);

  function toggleTilt() {
    map?.easeTo(
      isTilted
        ? { pitch: 0, bearing: 0, duration: 700 }
        : { pitch: 58, bearing: -18, zoom: Math.max(map.getZoom(), 16.8), duration: 1_100 },
    );
  }

  return (
    <div className="pointer-events-auto flex flex-col items-center gap-2.5">
      <button
        type="button"
        aria-label={areBusesShown ? labels.hideBuses : labels.showBuses}
        aria-pressed={areBusesShown}
        disabled={!map}
        className={cn(
          controlButtonClassName,
          "size-12 rounded-full bg-ios-grouped-cell shadow-ios-raised hover:bg-ios-grouped-cell sm:size-10 sm:rounded-ios-sm [&_svg]:size-5.5",
          areBusesShown &&
            "bg-ios-tint text-white hover:bg-ios-tint hover:text-white dark:text-black dark:hover:text-black",
        )}
        onClick={onToggleBuses}
      >
        <BusIcon />
      </button>
      <button
        type="button"
        aria-label={isTilted ? labels.view2d : labels.view3d}
        disabled={!map}
        className={cn(
          controlButtonClassName,
          "size-12 rounded-full bg-ios-grouped-cell text-ios-subheadline font-semibold shadow-ios-raised hover:bg-ios-grouped-cell sm:size-10 sm:rounded-ios-sm",
        )}
        onClick={toggleTilt}
      >
        <span aria-hidden="true">{isTilted ? "2D" : "3D"}</span>
      </button>
      <button
        type="button"
        aria-label={
          locationState === "loading"
            ? labels.locating
            : locationState === "error"
              ? labels.locationError
              : labels.showLocation
        }
        aria-pressed={locationState === "active"}
        disabled={locationState === "loading"}
        className={cn(
          controlButtonClassName,
          "size-12 rounded-full bg-ios-grouped-cell shadow-ios-raised sm:size-10 sm:rounded-ios-sm [&_svg]:size-5.5",
          locationState === "active" && "text-ios-blue",
          locationState === "error" && "text-ios-red",
        )}
        onClick={onLocate}
      >
        <CrosshairIcon className={locationState === "loading" ? "animate-pulse" : undefined} />
      </button>
      <div className="hidden flex-col overflow-hidden rounded-ios-sm bg-ios-grouped-cell shadow-ios-raised sm:flex">
        <button
          type="button"
          aria-label={labels.zoomIn}
          disabled={!map}
          className={cn(controlButtonClassName, "size-10")}
          onClick={function zoomIn() {
            map?.zoomIn();
          }}
        >
          <PlusIcon />
        </button>
        <span aria-hidden="true" className="mx-2 h-px bg-ios-separator" />
        <button
          type="button"
          aria-label={labels.zoomOut}
          disabled={!map}
          className={cn(controlButtonClassName, "size-10")}
          onClick={function zoomOut() {
            map?.zoomOut();
          }}
        >
          <MinusIcon />
        </button>
      </div>
    </div>
  );
}
