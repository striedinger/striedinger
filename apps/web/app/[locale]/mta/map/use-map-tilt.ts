import type { Map as MapLibreMap } from "maplibre-gl";

import { useSyncExternalStore } from "react";

export function useMapTilt<MapType extends MapLibreMap>(map: Readonly<MapType> | null): boolean {
  return useSyncExternalStore(
    function subscribe(notify) {
      map?.on("pitch", notify);
      return function unsubscribe() {
        map?.off("pitch", notify);
      };
    },
    function readTilt() {
      return map !== null && map.getPitch() > 1;
    },
    function readServerTilt() {
      return false;
    },
  );
}
