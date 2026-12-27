import type { Map as MapLibreMap } from "maplibre-gl";

import { useEffect } from "react";

import type { BusStop } from "./types";

import { getBusTiles } from "../../../../lib/mta/bus-tiles";
import { isRecord } from "../../../../lib/values";
import { setSourceData } from "./map-source";

const smallestStopZoom = 14.8;
const settleMilliseconds = 150;
const loadedTiles = new Map<string, readonly BusStop[]>();

function isBusStopList(value: unknown): value is BusStop[] {
  return (
    Array.isArray(value) &&
    value.every(function isBusStop(stop: unknown) {
      return isRecord(stop) && typeof stop["id"] === "string";
    })
  );
}

async function loadTile<SignalType extends AbortSignal>(
  tile: string,
  signal: Readonly<SignalType>,
): Promise<void> {
  if (loadedTiles.has(tile)) return;
  const response = await fetch(`/bus-stops/${tile}.json`, { signal });
  const stops: unknown = response.ok ? await response.json() : null;
  if (isBusStopList(stops)) loadedTiles.set(tile, stops);
}

function showStops<MapType extends MapLibreMap>(
  map: Readonly<MapType>,
  stops: readonly BusStop[],
): void {
  setSourceData(map, "bus-stops", {
    type: "FeatureCollection",
    features: stops.map(function toFeature(stop) {
      return {
        type: "Feature" as const,
        geometry: {
          type: "Point" as const,
          coordinates: [stop.longitude, stop.latitude] as [number, number],
        },
        properties: { id: stop.id },
      };
    }),
  });
}

export function useBusStops<MapType extends MapLibreMap>(
  map: Readonly<MapType> | null,
  isEnabled: boolean,
): void {
  useEffect(
    function followStops(): (() => void) | undefined {
      if (!map || !isEnabled) return undefined;
      const activeMap = map;
      const controller = new AbortController();
      let timeoutId: number | undefined;
      let shownKey = "";

      async function loadStops() {
        if (activeMap.getZoom() < smallestStopZoom) return;
        const bounds = activeMap.getBounds();
        const tiles = getBusTiles({
          west: bounds.getWest(),
          east: bounds.getEast(),
          north: bounds.getNorth(),
          south: bounds.getSouth(),
        });
        await Promise.allSettled(
          tiles.map(function load(tile) {
            return loadTile(tile, controller.signal);
          }),
        );
        if (controller.signal.aborted) return;
        const ready = tiles.filter(function isLoaded(tile) {
          return loadedTiles.has(tile);
        });
        const key = ready.join(" ");
        if (key === shownKey) return;
        shownKey = key;
        showStops(
          activeMap,
          ready.flatMap(function readTile(tile) {
            return loadedTiles.get(tile) ?? [];
          }),
        );
      }

      function handleMove() {
        window.clearTimeout(timeoutId);
        timeoutId = window.setTimeout(function load() {
          void loadStops();
        }, settleMilliseconds);
      }

      handleMove();
      activeMap.on("moveend", handleMove);
      return function hideStops() {
        controller.abort();
        window.clearTimeout(timeoutId);
        activeMap.off("moveend", handleMove);
        if (activeMap.getSource("bus-stops")) showStops(activeMap, []);
      };
    },
    [map, isEnabled],
  );
}
