import type { Map as MapLibreMap } from "maplibre-gl";

import { useEffect } from "react";

import type { LiveTrain } from "./types";

import { createTrainFeatures } from "./subway-map-data";
import { setSourceData } from "./use-subway-map";

const frameIntervalMilliseconds = 100;

export function useLiveTrainLayer<MapType extends MapLibreMap>(
  map: Readonly<MapType> | null,
  trains: readonly LiveTrain[],
  selectedRoute: string | null,
  selectedTrainId: string | null,
): void {
  useEffect(
    function animateTrains(): (() => void) | undefined {
      if (!map) return undefined;
      let frameId = 0;
      let lastFrameTime = Number.NEGATIVE_INFINITY;
      function renderFrame(frameTime: number) {
        frameId = requestAnimationFrame(renderFrame);
        if (!map || frameTime - lastFrameTime < frameIntervalMilliseconds) return;
        lastFrameTime = frameTime;
        setSourceData(
          map,
          "trains",
          createTrainFeatures(trains, Date.now() / 1_000, selectedRoute, selectedTrainId),
        );
      }
      frameId = requestAnimationFrame(renderFrame);
      return function stopAnimating() {
        cancelAnimationFrame(frameId);
      };
    },
    [map, trains, selectedRoute, selectedTrainId],
  );
}
