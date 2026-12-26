import type { Map as MapLibreMap } from "maplibre-gl";
import type * as React from "react";

import { CompassNeedleIcon } from "@workspace/icons/compass-needle-icon";
import { useSyncExternalStore } from "react";

import type { SubwayMapLabels } from "./types";

interface MapCompassProps {
  readonly labels: SubwayMapLabels;
  readonly map: MapLibreMap | null;
}

export function MapCompass<Props extends MapCompassProps>({
  labels,
  map,
}: Readonly<Props>): React.JSX.Element | null {
  const bearing = useSyncExternalStore(
    function subscribe(notify) {
      map?.on("rotate", notify);
      return function unsubscribe() {
        map?.off("rotate", notify);
      };
    },
    function readBearing() {
      return Math.round(map?.getBearing() ?? 0);
    },
    function readServerBearing() {
      return 0;
    },
  );
  if (bearing === 0) return null;

  return (
    <button
      type="button"
      aria-label={labels.pointNorth}
      className="pointer-events-auto relative flex size-8 items-center justify-center rounded-full bg-ios-grouped-cell shadow-ios-raised outline-none zoom-in-75 fade-in before:absolute before:-inset-1.5 focus-visible:ring-2 focus-visible:ring-ios-tint/50 active:scale-92 motion-safe:animate-in motion-safe:transition-transform motion-safe:duration-150 [&_svg]:size-6"
      onClick={function pointNorth() {
        map?.easeTo({ bearing: 0, duration: 400 });
      }}
    >
      <CompassNeedleIcon style={{ transform: `rotate(${-bearing}deg)` }} />
    </button>
  );
}
