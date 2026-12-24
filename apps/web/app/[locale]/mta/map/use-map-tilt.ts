import type { Map as MapLibreMap } from "maplibre-gl";

import { useSyncExternalStore } from "react";

export function useMapTilt<MapType extends MapLibreMap>(map: Readonly<MapType> | null): boolean {
  return useSyncExternalStore(
    function subscribe(notify) {
      map?.on("move", notify);
      return function unsubscribe() {
        map?.off("move", notify);
      };
    },
    function readTilt() {
      return map !== null && (map.getPitch() > 1 || Math.abs(map.getBearing()) > 1);
    },
    function readServerTilt() {
      return false;
    },
  );
}
