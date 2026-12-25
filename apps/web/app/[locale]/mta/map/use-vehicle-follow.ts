import type { Map as MapLibreMap } from "maplibre-gl";

import { useEffect, useEffectEvent } from "react";

import type { MapSelection } from "./types";

import { locateVehicle } from "./vehicle-finder";

const smallestMovePixels = 0.6;
const easingShare = 0.14;

const followEventData = { isFollowing: true } as const;

export function isFollowEvent(event: object): boolean {
  return "isFollowing" in event;
}

export function useVehicleFollow<MapType extends MapLibreMap>(
  map: Readonly<MapType> | null,
  selection: MapSelection | null,
  isFollowing: boolean,
  readOffset: () => readonly [number, number],
  onStop: () => void,
): void {
  const readTargetOffset = useEffectEvent(readOffset);
  const stopFollowing = useEffectEvent(onStop);

  useEffect(
    function followVehicle(): (() => void) | undefined {
      if (!map || !selection || selection.kind === "station" || !isFollowing) return undefined;
      const activeMap = map;
      const vehicle = selection;
      let frameId = requestAnimationFrame(keepInView);

      function keepInView() {
        frameId = requestAnimationFrame(keepInView);
        if (activeMap.isMoving()) return;
        const coordinate = locateVehicle(activeMap, vehicle);
        if (!coordinate) return;
        const { clientWidth, clientHeight } = activeMap.getContainer();
        const [offsetX, offsetY] = readTargetOffset();
        const point = activeMap.project(coordinate);
        const deltaX = point.x - clientWidth / 2 - offsetX;
        const deltaY = point.y - clientHeight / 2 - offsetY;
        const pixels = Math.hypot(deltaX, deltaY);
        if (pixels < smallestMovePixels) return;
        const share = pixels < 4 ? 1 : easingShare;
        activeMap.jumpTo(
          {
            center: activeMap.unproject([
              clientWidth / 2 + deltaX * share,
              clientHeight / 2 + deltaY * share,
            ]),
          },
          followEventData,
        );
      }

      function handleDrag() {
        stopFollowing();
      }

      activeMap.on("dragstart", handleDrag);
      return function stop() {
        cancelAnimationFrame(frameId);
        activeMap.off("dragstart", handleDrag);
      };
    },
    [map, selection, isFollowing],
  );
}
