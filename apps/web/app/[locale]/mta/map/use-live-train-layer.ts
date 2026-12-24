import type { Map as MapLibreMap } from "maplibre-gl";

import { useEffect, useEffectEvent } from "react";

import type { LiveTrain } from "./types";

import { containsPoint, toLocalPoint, type LocalBounds } from "./local-space";
import { createRailwayLayer, railwayLayerId } from "./railway-layer";
import { trackGeometry } from "./subway-map-data";
import { createTrainCanvas } from "./train-canvas";
import { findNearestTrain, registerTrainFinder } from "./train-finder";
import { getTrainScale } from "./train-placement";
import { samplePath } from "./train-positions";
import { createTrainSimulator, type SimulatedTrain } from "./train-simulator";

const stepIntervalMilliseconds = 100;
const slowestFrameMilliseconds = 250;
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

export function useLiveTrainLayer<MapType extends MapLibreMap>(
  map: Readonly<MapType> | null,
  trains: readonly LiveTrain[],
  selectedRoute: string | null,
  selectedTrainId: string | null,
): void {
  const readProps = useEffectEvent(function readProps() {
    return { trains, selectedRoute, selectedTrainId };
  });

  useEffect(
    function animateTrains(): (() => void) | undefined {
      if (!map) return undefined;
      const activeMap = map;
      const simulator = createTrainSimulator(trackGeometry);
      const canvas = createTrainCanvas(activeMap);
      const colorSchemeQuery = window.matchMedia("(prefers-color-scheme: dark)");
      let previousTrains: ReadonlyMap<string, SimulatedTrain> = new Map();
      let currentTrains: ReadonlyMap<string, SimulatedTrain> = new Map();
      let matrix: Readonly<Float32Array> | null = null;
      let frameId = 0;
      let lastStepTime = Number.NEGATIVE_INFINITY;
      let lastPaintTime = Number.NEGATIVE_INFINITY;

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
          const point = samplePath(path, shownDistance);
          if (!point || !containsPoint(bounds, point.local)) continue;
          const shownTrain = { train, path, distance: shownDistance };
          if (trainId === selectedId) selectedTrain = shownTrain;
          else visibleTrains.push(shownTrain);
        }
        if (selectedTrain) visibleTrains.push(selectedTrain);
        return visibleTrains;
      }

      function stepSimulation(time: number) {
        if (time - lastStepTime < stepIntervalMilliseconds) return;
        previousTrains = currentTrains;
        currentTrains = simulator.step(readProps().trains, Date.now() / 1_000);
        lastStepTime = time;
      }

      function paintTrains() {
        if (!matrix) return;
        const time = performance.now();
        lastPaintTime = time;
        canvas.paint({
          trains: collectVisibleTrains(time),
          matrix,
          scale: getTrainScale(activeMap.getZoom()),
          selectedTrainId: readProps().selectedTrainId,
          isDark: colorSchemeQuery.matches,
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
                isDark: colorSchemeQuery.matches,
              };
            },
            function saveMatrix(nextMatrix) {
              matrix = nextMatrix;
            },
          ),
          "subway-stations",
        );
      }

      function renderFrame(time: number) {
        frameId = requestAnimationFrame(renderFrame);
        stepSimulation(time);
        const { metersPerPixel } = getTrainScale(activeMap.getZoom());
        const frameMilliseconds = Math.min(
          slowestFrameMilliseconds,
          (1_000 * metersPerPixel) / (fastTrainMetersPerSecond * framesPerPixel),
        );
        if (time - lastPaintTime >= frameMilliseconds) paintTrains();
      }

      addRailwayLayer();
      activeMap.on("styledata", addRailwayLayer);
      activeMap.on("render", paintTrains);
      const unregisterTrainFinder = registerTrainFinder(activeMap, function findTrain(point) {
        return findNearestTrain(
          activeMap,
          collectVisibleTrains(performance.now()),
          getTrainScale(activeMap.getZoom()),
          point,
        );
      });
      frameId = requestAnimationFrame(renderFrame);
      return function stopAnimating() {
        cancelAnimationFrame(frameId);
        activeMap.off("styledata", addRailwayLayer);
        activeMap.off("render", paintTrains);
        unregisterTrainFinder();
        canvas.remove();
      };
    },
    [map],
  );
}
