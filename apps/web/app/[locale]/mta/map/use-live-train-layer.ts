import type { Map as MapLibreMap } from "maplibre-gl";

import { useEffect } from "react";

import type { LiveTrain } from "./types";

import { createTrainHitAreas, createTrainPainter } from "./train-painter";
import { setSourceData } from "./use-subway-map";

const frameIntervalMilliseconds = 50;
const hitAreaIntervalMilliseconds = 500;

export function useLiveTrainLayer<MapType extends MapLibreMap>(
  map: Readonly<MapType> | null,
  trains: readonly LiveTrain[],
  selectedRoute: string | null,
  selectedTrainId: string | null,
): void {
  useEffect(
    function animateTrains(): (() => void) | undefined {
      if (!map) return undefined;
      const painter = createTrainPainter(map);
      let frameId = 0;
      let lastFrameTime = Number.NEGATIVE_INFINITY;
      let lastHitAreaTime = Number.NEGATIVE_INFINITY;

      function paintTrains() {
        painter.paint(trains, Date.now() / 1_000, selectedRoute, selectedTrainId);
      }

      function renderFrame(frameTime: number) {
        frameId = requestAnimationFrame(renderFrame);
        if (frameTime - lastFrameTime >= frameIntervalMilliseconds) {
          lastFrameTime = frameTime;
          paintTrains();
        }
        if (map && frameTime - lastHitAreaTime >= hitAreaIntervalMilliseconds) {
          lastHitAreaTime = frameTime;
          setSourceData(
            map,
            "trains",
            createTrainHitAreas(trains, Date.now() / 1_000, selectedRoute, map.getZoom()),
          );
        }
      }

      paintTrains();
      map.on("render", paintTrains);
      frameId = requestAnimationFrame(renderFrame);
      return function stopAnimating() {
        cancelAnimationFrame(frameId);
        map.off("render", paintTrains);
        painter.remove();
      };
    },
    [map, trains, selectedRoute, selectedTrainId],
  );
}
