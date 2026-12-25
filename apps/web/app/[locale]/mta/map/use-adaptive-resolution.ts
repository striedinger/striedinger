import type { Map as MapLibreMap } from "maplibre-gl";

import { useEffect } from "react";

const slowFrameMilliseconds = 27;
const longestFrameMilliseconds = 250;
const framesPerCheck = 24;
const resolutionStep = 0.5;
const lowestPixelRatio = 1.25;

export function useAdaptiveResolution<MapType extends MapLibreMap>(
  map: Readonly<MapType> | null,
): void {
  useEffect(
    function watchFrameRate(): (() => void) | undefined {
      if (!map || map.getPixelRatio() <= lowestPixelRatio) return undefined;
      const activeMap = map;
      let frameId = 0;
      let previousTime = 0;
      let frameTimes: number[] = [];
      let isTooSlow = false;

      function measureFrame(time: number) {
        frameId = requestAnimationFrame(measureFrame);
        const duration = time - previousTime;
        previousTime = time;
        if (duration < longestFrameMilliseconds) frameTimes.push(duration);
        if (frameTimes.length < framesPerCheck) return;
        const typicalTime = frameTimes.toSorted(function byLength(first, second) {
          return first - second;
        })[framesPerCheck / 2];
        isTooSlow = (typicalTime ?? 0) > slowFrameMilliseconds;
        frameTimes = [];
      }

      function startMeasuring() {
        cancelAnimationFrame(frameId);
        frameTimes = [];
        previousTime = Number.NEGATIVE_INFINITY;
        frameId = requestAnimationFrame(measureFrame);
      }

      function lowerResolution() {
        cancelAnimationFrame(frameId);
        const pixelRatio = activeMap.getPixelRatio();
        if (!isTooSlow || pixelRatio <= lowestPixelRatio) return;
        isTooSlow = false;
        activeMap.setPixelRatio(Math.max(lowestPixelRatio, pixelRatio - resolutionStep));
      }

      activeMap.on("dragstart", startMeasuring);
      activeMap.on("zoomstart", startMeasuring);
      activeMap.on("idle", lowerResolution);
      return function stopWatching() {
        cancelAnimationFrame(frameId);
        activeMap.off("dragstart", startMeasuring);
        activeMap.off("zoomstart", startMeasuring);
        activeMap.off("idle", lowerResolution);
      };
    },
    [map],
  );
}
