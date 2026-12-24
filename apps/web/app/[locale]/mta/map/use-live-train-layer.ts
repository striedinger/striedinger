import type { Map as MapLibreMap } from "maplibre-gl";

import { useEffect, useEffectEvent } from "react";

import type { LiveTrain } from "./types";

import { createRailwayLayer, railwayLayerId, type RailwayScene } from "./railway-layer";
import { createCarInstances, createTrainHitAreas, findVisibleTrains } from "./railway-scene";
import { trackGeometry } from "./subway-map-data";
import { createTrainPainter } from "./train-painter";
import { getTrainScale } from "./train-placement";
import { createTrainSimulator, type SimulatedTrain } from "./train-simulator";
import { setSourceData } from "./use-subway-map";

const frameIntervalMilliseconds = 32;
const hitAreaIntervalMilliseconds = 500;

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
      const painter = createTrainPainter(activeMap);
      const colorSchemeQuery = window.matchMedia("(prefers-color-scheme: dark)");
      let simulatedTrains: readonly SimulatedTrain[] = [];
      let frameId = 0;
      let lastFrameTime = Number.NEGATIVE_INFINITY;
      let lastHitAreaTime = Number.NEGATIVE_INFINITY;

      function readScene(): RailwayScene {
        const zoom = activeMap.getZoom();
        const scale = getTrainScale(zoom);
        return {
          cars: scale.isDetailed
            ? createCarInstances(
                findVisibleTrains(activeMap, simulatedTrains, scale),
                scale,
                readProps().selectedTrainId,
              )
            : new Float32Array(),
          scale,
          zoom,
          isDark: colorSchemeQuery.matches,
        };
      }

      function addRailwayLayer() {
        if (activeMap.getLayer("subway-stations") && !activeMap.getLayer(railwayLayerId))
          activeMap.addLayer(createRailwayLayer(readScene), "subway-stations");
      }

      function paintTrains() {
        const scale = getTrainScale(activeMap.getZoom());
        painter.paint(
          findVisibleTrains(activeMap, simulatedTrains, scale),
          scale,
          readProps().selectedTrainId,
        );
      }

      function renderFrame(frameTime: number) {
        frameId = requestAnimationFrame(renderFrame);
        if (frameTime - lastFrameTime < frameIntervalMilliseconds) return;
        lastFrameTime = frameTime;
        const props = readProps();
        simulatedTrains = [...simulator.step(props.trains, Date.now() / 1_000).values()].filter(
          function matchesRoute({ train }) {
            return props.selectedRoute === null || train.route === props.selectedRoute;
          },
        );
        const scale = getTrainScale(activeMap.getZoom());
        if (scale.isDetailed) activeMap.triggerRepaint();
        else paintTrains();
        if (frameTime - lastHitAreaTime < hitAreaIntervalMilliseconds) return;
        lastHitAreaTime = frameTime;
        setSourceData(activeMap, "trains", createTrainHitAreas(simulatedTrains, scale));
      }

      addRailwayLayer();
      activeMap.on("styledata", addRailwayLayer);
      activeMap.on("render", paintTrains);
      frameId = requestAnimationFrame(renderFrame);
      return function stopAnimating() {
        cancelAnimationFrame(frameId);
        activeMap.off("styledata", addRailwayLayer);
        activeMap.off("render", paintTrains);
        painter.remove();
      };
    },
    [map],
  );
}
