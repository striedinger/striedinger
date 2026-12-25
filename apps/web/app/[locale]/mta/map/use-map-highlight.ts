import type { Map as MapLibreMap } from "maplibre-gl";

import { useEffect } from "react";

import type { LiveTrain, MapStation } from "./types";

import { createJourneyFeatures, createStationHighlight } from "./map-highlight";
import { setSourceData } from "./map-source";

export function useMapHighlight<MapType extends MapLibreMap>(
  map: Readonly<MapType> | null,
  station: MapStation | undefined,
  train: LiveTrain | undefined,
): void {
  useEffect(
    function showHighlight() {
      if (!map) return;
      const features = train
        ? createJourneyFeatures(train, Date.now() / 1_000)
        : station
          ? createStationHighlight(station)
          : [];
      setSourceData(map, "highlight", { type: "FeatureCollection", features });
    },
    [map, station, train],
  );
}
