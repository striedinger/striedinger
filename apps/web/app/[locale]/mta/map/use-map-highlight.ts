import type { Map as MapLibreMap } from "maplibre-gl";

import { useEffect } from "react";

import type { Trip } from "./trip-planner";
import type { BusStop, LiveTrain, MapStation } from "./types";

import {
  createJourneyFeatures,
  createPlaceHighlight,
  createStationHighlight,
  createTripFeatures,
} from "./map-highlight";
import { setSourceData } from "./map-source";

export function useMapHighlight<MapType extends MapLibreMap>(
  map: Readonly<MapType> | null,
  station: MapStation | undefined,
  train: LiveTrain | undefined,
  stop: BusStop | null,
  trip: Trip | null,
): void {
  useEffect(
    function showHighlight() {
      if (!map) return;
      const features = train
        ? createJourneyFeatures(train, Date.now() / 1_000)
        : station
          ? createStationHighlight(station)
          : trip
            ? createTripFeatures(trip)
            : stop
              ? createPlaceHighlight(stop.longitude, stop.latitude)
              : [];
      setSourceData(map, "highlight", { type: "FeatureCollection", features });
    },
    [map, station, train, stop, trip],
  );
}
