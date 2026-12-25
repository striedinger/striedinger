import type { Map as MapLibreMap } from "maplibre-gl";

import { useEffect, useState } from "react";

import type { LiveBus } from "./types";

import { getBusTiles } from "../../../../lib/mta/bus-tiles";
import { decodePolyline } from "../../../../lib/mta/polyline";
import { isRecord } from "../../../../lib/values";
import { smallestBusZoom } from "./bus-placement";
import { isFollowEvent } from "./use-vehicle-follow";

export interface LiveBusState {
  readonly buses: readonly LiveBus[];
  readonly visibleCount: number;
  readonly status: "off" | "far" | "loading" | "live" | "error";
}

const refreshMilliseconds = 12_000;
const oldestDataMilliseconds = 120_000;
const settleMilliseconds = 200;
const hiddenState: LiveBusState = { buses: [], visibleCount: 0, status: "off" };
const farState: LiveBusState = { buses: [], visibleCount: 0, status: "far" };

function isLiveBusList(value: unknown): value is LiveBus[] {
  return (
    Array.isArray(value) &&
    value.every(function isLiveBus(bus: unknown) {
      return isRecord(bus) && typeof bus["id"] === "string" && typeof bus["path"] === "string";
    })
  );
}

async function fetchTile<SignalType extends AbortSignal>(
  tile: string,
  signal: Readonly<SignalType>,
): Promise<readonly LiveBus[]> {
  const response = await fetch(`/live-buses/${tile}.json`, { signal });
  if (!response.ok) throw new Error("Live buses failed to load");
  const buses: unknown = await response.json();
  if (!isLiveBusList(buses)) throw new Error("Live buses have an unexpected format");
  return buses;
}

function mergeTiles(tiles: Iterable<readonly LiveBus[]>): LiveBus[] {
  const buses = new Map<string, LiveBus>();
  for (const tile of tiles)
    for (const bus of tile) {
      const known = buses.get(bus.id);
      if (!known || known.updatedAt < bus.updatedAt) buses.set(bus.id, bus);
    }
  return [...buses.values()];
}

function readTiles<MapType extends MapLibreMap>(map: Readonly<MapType>): string[] {
  const bounds = map.getBounds();
  return getBusTiles({
    west: bounds.getWest(),
    east: bounds.getEast(),
    north: bounds.getNorth(),
    south: bounds.getSouth(),
  });
}

function countVisibleBuses<MapType extends MapLibreMap>(
  map: Readonly<MapType>,
  buses: readonly LiveBus[],
): number {
  const bounds = map.getBounds();
  return buses.filter(function isVisible(bus) {
    const position = decodePolyline(bus.path).at(-1);
    return position !== undefined && bounds.contains([position[0], position[1]]);
  }).length;
}

export function useLiveBuses<MapType extends MapLibreMap>(
  map: Readonly<MapType> | null,
  isEnabled: boolean,
): LiveBusState {
  const [state, setState] = useState<LiveBusState>(farState);

  useEffect(
    function followBuses(): (() => void) | undefined {
      if (!map || !isEnabled) return undefined;
      const activeMap = map;
      const controller = new AbortController();
      const loadedTiles = new Map<string, { buses: readonly LiveBus[]; time: number }>();
      const pendingTiles = new Set<string>();
      let timeoutId: number | undefined;

      function publish(visibleTiles: readonly string[], hasFailed: boolean) {
        const buses = mergeTiles(
          visibleTiles.flatMap(function readTile(tile) {
            const loaded = loadedTiles.get(tile);
            return loaded ? [loaded.buses] : [];
          }),
        );
        setState({
          buses,
          visibleCount: countVisibleBuses(activeMap, buses),
          status: hasFailed && buses.length === 0 ? "error" : "live",
        });
      }

      async function loadBuses() {
        window.clearTimeout(timeoutId);
        if (document.visibilityState !== "visible") return;
        if (activeMap.getZoom() < smallestBusZoom) {
          setState(farState);
          return;
        }
        timeoutId = window.setTimeout(startLoading, refreshMilliseconds);
        const now = performance.now();
        const visibleTiles = readTiles(activeMap);
        for (const tile of loadedTiles.keys())
          if (!visibleTiles.includes(tile)) loadedTiles.delete(tile);
        const staleTiles = visibleTiles.filter(function isStale(tile) {
          const loaded = loadedTiles.get(tile);
          return (
            !pendingTiles.has(tile) &&
            (!loaded || now - loaded.time > refreshMilliseconds - settleMilliseconds)
          );
        });
        if (staleTiles.length === 0) {
          if (pendingTiles.size === 0) publish(visibleTiles, false);
          return;
        }
        for (const tile of staleTiles) pendingTiles.add(tile);
        const results = await Promise.allSettled(
          staleTiles.map(function loadTile(tile) {
            return fetchTile(tile, controller.signal);
          }),
        );
        for (const tile of staleTiles) pendingTiles.delete(tile);
        if (controller.signal.aborted) return;
        let hasFailed = false;
        for (const [index, result] of results.entries()) {
          const tile = staleTiles[index];
          if (tile === undefined) continue;
          if (result.status === "fulfilled")
            loadedTiles.set(tile, { buses: result.value, time: now });
          else hasFailed = true;
        }
        for (const [tile, { time }] of loadedTiles)
          if (now - time > oldestDataMilliseconds) loadedTiles.delete(tile);
        publish(readTiles(activeMap), hasFailed);
      }

      function startLoading() {
        void loadBuses();
      }

      function handleMove<EventType extends object>(event: Readonly<EventType>) {
        if (isFollowEvent(event)) return;
        window.clearTimeout(timeoutId);
        timeoutId = window.setTimeout(startLoading, settleMilliseconds);
      }

      startLoading();
      activeMap.on("moveend", handleMove);
      document.addEventListener("visibilitychange", startLoading);
      return function stopFollowing() {
        controller.abort();
        window.clearTimeout(timeoutId);
        activeMap.off("moveend", handleMove);
        document.removeEventListener("visibilitychange", startLoading);
      };
    },
    [map, isEnabled],
  );

  return isEnabled ? state : hiddenState;
}
