import type { Map as MapLibreMap } from "maplibre-gl";

import { useEffect, useEffectEvent } from "react";

import type { LiveBus, LiveFerry, LiveTrain, MapSelection } from "./types";

import { getBusScale, placeBus, type PlacedBus } from "./bus-placement";
import { createBusSimulator, type SimulatedBus } from "./bus-simulator";
import { placeFerry, type PlacedFerry } from "./ferry-placement";
import { createFerrySimulator, type SimulatedFerry } from "./ferry-simulator";
import { sampleLocalPath } from "./local-path";
import { containsPoint, toLocalPoint, type LocalBounds } from "./local-space";
import { showTracksUnderground } from "./map-style";
import { createRailwayLayer, railwayLayerId } from "./railway-layer";
import { trackGeometry } from "./subway-map-data";
import { createTrainCanvas } from "./train-canvas";
import { getTrainScale } from "./train-placement";
import { samplePathPoint } from "./train-positions";
import { createTrainSimulator, type SimulatedTrain } from "./train-simulator";
import {
  findNearestBus,
  findNearestFerry,
  findNearestTrain,
  registerVehicleFinder,
} from "./vehicle-finder";

const stepIntervalMilliseconds = 100;
const slowestFrameMilliseconds = 250;
const fastestFrameMilliseconds = 12;
const fastTrainMetersPerSecond = 20;
const framesPerPixel = 4;

function readBounds<MapType extends MapLibreMap>(
  map: Readonly<MapType>,
  marginMeters: number,
): LocalBounds {
  const bounds = map.getBounds();
  const [west, north] = toLocalPoint([bounds.getWest(), bounds.getNorth()]);
  const [east, south] = toLocalPoint([bounds.getEast(), bounds.getSouth()]);
  return {
    west: west - marginMeters,
    east: east + marginMeters,
    north: north - marginMeters,
    south: south + marginMeters,
  };
}

interface LiveVehicles {
  readonly trains: readonly LiveTrain[];
  readonly buses: readonly LiveBus[];
  readonly ferries: readonly LiveFerry[];
}

export function useLiveTrainLayer<MapType extends MapLibreMap>(
  map: Readonly<MapType> | null,
  { trains, buses, ferries }: LiveVehicles,
  selectedRoute: string | null,
  selection: MapSelection | null,
  isDark: boolean,
): void {
  const readProps = useEffectEvent(function readProps() {
    return {
      trains,
      buses,
      ferries,
      isDark,
      selectedRoute,
      selectedTrainId: selection?.kind === "train" ? selection.id : null,
      selectedBusId: selection?.kind === "bus" ? selection.id : null,
      selectedFerryId: selection?.kind === "ferry" ? selection.id : null,
    };
  });

  useEffect(
    function animateTrains(): (() => void) | undefined {
      if (!map) return undefined;
      const activeMap = map;
      const simulator = createTrainSimulator(trackGeometry);
      const canvas = createTrainCanvas(activeMap);
      let previousTrains: ReadonlyMap<string, SimulatedTrain> = new Map();
      let currentTrains: ReadonlyMap<string, SimulatedTrain> = new Map();
      const busSimulator = createBusSimulator();
      let previousBuses: ReadonlyMap<string, SimulatedBus> = new Map();
      let currentBuses: ReadonlyMap<string, SimulatedBus> = new Map();
      const ferrySimulator = createFerrySimulator();
      let previousFerries: ReadonlyMap<string, SimulatedFerry> = new Map();
      let currentFerries: ReadonlyMap<string, SimulatedFerry> = new Map();
      let matrix: Readonly<Float32Array> | null = null;
      let frameId = 0;
      let lastStepTime = Number.NEGATIVE_INFINITY;
      let lastPaintTime = Number.NEGATIVE_INFINITY;
      let framesSinceMapPaint = 0;

      function collectVisibleTrains(time: number): SimulatedTrain[] {
        const progress = Math.min(1, (time - lastStepTime) / stepIntervalMilliseconds);
        const bounds = readBounds(activeMap, 400);
        const { selectedRoute: visibleRoute, selectedTrainId: selectedId } = readProps();
        const visibleTrains: SimulatedTrain[] = [];
        let selectedTrain: SimulatedTrain | null = null;
        for (const [trainId, { train, path, distance }] of currentTrains) {
          if (visibleRoute !== null && train.route !== visibleRoute) continue;
          const previous = previousTrains.get(trainId);
          const start = previous?.path === path ? previous.distance : distance;
          const shownDistance = start + (distance - start) * progress;
          const point = samplePathPoint(path, shownDistance);
          if (!point || !containsPoint(bounds, point)) continue;
          const shownTrain = { train, path, distance: shownDistance };
          if (trainId === selectedId) selectedTrain = shownTrain;
          else visibleTrains.push(shownTrain);
        }
        if (selectedTrain) visibleTrains.push(selectedTrain);
        return visibleTrains;
      }

      function collectVisibleBuses(time: number): PlacedBus[] {
        if (currentBuses.size === 0) return [];
        const progress = Math.min(1, (time - lastStepTime) / stepIntervalMilliseconds);
        const bounds = readBounds(activeMap, 60);
        const { metersPerPixel } = getTrainScale(activeMap.getZoom());
        const scale = getBusScale(activeMap.getZoom(), metersPerPixel);
        const visibleBuses: PlacedBus[] = [];
        for (const [busId, bus] of currentBuses) {
          const previous = previousBuses.get(busId);
          const start = previous?.path === bus.path ? previous.distance : bus.distance;
          const distance = start + (bus.distance - start) * progress;
          if (containsPoint(bounds, sampleLocalPath(bus.path, distance)))
            visibleBuses.push(placeBus(bus, distance, scale));
        }
        return visibleBuses.toSorted(function paintNorthFirst(first, second) {
          return first.center[1] - second.center[1];
        });
      }

      function collectVisibleFerries(time: number): PlacedFerry[] {
        if (currentFerries.size === 0) return [];
        const progress = Math.min(1, (time - lastStepTime) / stepIntervalMilliseconds);
        const zoom = activeMap.getZoom();
        const { metersPerPixel } = getTrainScale(zoom);
        const bounds = readBounds(activeMap, 200 + 100 * metersPerPixel);
        const visibleFerries: PlacedFerry[] = [];
        for (const [ferryId, ferry] of currentFerries) {
          const previous = previousFerries.get(ferryId);
          const placed = placeFerry(ferry, previous, progress, zoom, metersPerPixel);
          if (containsPoint(bounds, placed.center)) visibleFerries.push(placed);
        }
        return visibleFerries;
      }

      function stepSimulation(time: number) {
        if (time - lastStepTime < stepIntervalMilliseconds) return;
        previousTrains = currentTrains;
        currentTrains = simulator.step(readProps().trains, Date.now() / 1_000);
        previousBuses = currentBuses;
        currentBuses = busSimulator.step(readProps().buses, Date.now() / 1_000);
        previousFerries = currentFerries;
        currentFerries = ferrySimulator.step(readProps().ferries, Date.now() / 1_000);
        lastStepTime = time;
      }

      function paintTrains(time: number) {
        if (!matrix) return;
        lastPaintTime = time;
        const scale = getTrainScale(activeMap.getZoom());
        const { selectedTrainId, selectedBusId, selectedFerryId } = readProps();
        canvas.paint({
          trains: collectVisibleTrains(time),
          matrix,
          scale,
          selectedTrainId,
          buses: collectVisibleBuses(time),
          busScale: getBusScale(activeMap.getZoom(), scale.metersPerPixel),
          selectedBusId,
          ferries: collectVisibleFerries(time),
          selectedFerryId,
          areTrainsUnderground: readProps().buses.length > 0,
          zoom: activeMap.getZoom(),
          isDark: readProps().isDark,
        });
      }

      function addRailwayLayer() {
        if (!activeMap.getLayer("subway-stations") || activeMap.getLayer(railwayLayerId)) return;
        activeMap.addLayer(
          createRailwayLayer(
            function readView() {
              return {
                bounds: readBounds(activeMap, 100),
                zoom: activeMap.getZoom(),
                isDark: readProps().isDark,
                areTracksHidden: readProps().buses.length > 0,
              };
            },
            function saveMatrix(nextMatrix) {
              matrix = nextMatrix;
            },
          ),
          "subway-stations",
        );
      }

      function updateTrackStyle() {
        showTracksUnderground(activeMap, readProps().buses.length > 0);
      }

      function paintWithMap() {
        framesSinceMapPaint = 0;
        paintTrains(performance.now());
      }

      function renderFrame(time: number) {
        frameId = requestAnimationFrame(renderFrame);
        stepSimulation(time);
        const { metersPerPixel } = getTrainScale(activeMap.getZoom());
        const frameMilliseconds = Math.min(
          slowestFrameMilliseconds,
          Math.max(
            fastestFrameMilliseconds,
            (1_000 * metersPerPixel) / (fastTrainMetersPerSecond * framesPerPixel),
          ),
        );
        framesSinceMapPaint += 1;
        if (framesSinceMapPaint > 1 && time - lastPaintTime >= frameMilliseconds) paintTrains(time);
      }

      function findVehicle(point: { readonly x: number; readonly y: number }) {
        const time = performance.now();
        const scale = getTrainScale(activeMap.getZoom());
        const train = findNearestTrain(activeMap, collectVisibleTrains(time), scale, point);
        const bus = findNearestBus(
          activeMap,
          collectVisibleBuses(time),
          getBusScale(activeMap.getZoom(), scale.metersPerPixel),
          point,
        );
        const ferry = findNearestFerry(
          activeMap,
          collectVisibleFerries(time),
          scale.metersPerPixel,
          point,
        );
        let nearest = train;
        for (const vehicle of [bus, ferry])
          if (vehicle && (!nearest || vehicle.pixels < nearest.pixels)) nearest = vehicle;
        return nearest?.selection ?? null;
      }

      function locateSelected({ kind, id }: MapSelection) {
        const progress = Math.min(1, (performance.now() - lastStepTime) / stepIntervalMilliseconds);
        if (kind === "ferry") {
          const ferry = currentFerries.get(id);
          const start = previousFerries.get(id)?.position ?? ferry?.position;
          if (!ferry || !start) return null;
          return [
            start[0] + (ferry.position[0] - start[0]) * progress,
            start[1] + (ferry.position[1] - start[1]) * progress,
          ] as const;
        }
        if (kind === "bus") {
          const bus = currentBuses.get(id);
          const previous = previousBuses.get(id);
          if (!bus) return null;
          const start = previous?.path === bus.path ? previous.distance : bus.distance;
          return sampleLocalPath(bus.path, start + (bus.distance - start) * progress);
        }
        const train = currentTrains.get(id);
        const previous = previousTrains.get(id);
        if (!train) return null;
        const start = previous?.path === train.path ? previous.distance : train.distance;
        return samplePathPoint(train.path, start + (train.distance - start) * progress);
      }

      addRailwayLayer();
      activeMap.on("styledata", addRailwayLayer);
      activeMap.on("styledata", updateTrackStyle);
      activeMap.on("render", paintWithMap);
      const unregisterVehicleFinder = registerVehicleFinder(activeMap, {
        findAt: findVehicle,
        locate: locateSelected,
      });
      frameId = requestAnimationFrame(renderFrame);
      return function stopAnimating() {
        cancelAnimationFrame(frameId);
        activeMap.off("styledata", addRailwayLayer);
        activeMap.off("styledata", updateTrackStyle);
        activeMap.off("render", paintWithMap);
        unregisterVehicleFinder();
        canvas.remove();
      };
    },
    [map],
  );

  const hasBuses = buses.length > 0;
  useEffect(
    function updateTracks() {
      if (map) showTracksUnderground(map, hasBuses);
    },
    [map, hasBuses],
  );
}
