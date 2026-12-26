import type { Map as MapLibreMap } from "maplibre-gl";

import { readStoredValue, writeStoredValue } from "../../../../lib/browser-storage";

export interface MapCamera {
  readonly center: [number, number];
  readonly zoom: number;
  readonly bearing: number;
  readonly pitch: number;
}

const storageKey = "mta-map-camera";
const cityCamera: MapCamera = { center: [-73.955, 40.728], zoom: 11.2, bearing: 0, pitch: 0 };

export function readCamera(): MapCamera {
  const parts = (readStoredValue(storageKey) ?? "").split(",").map(Number);
  const [longitude, latitude, zoom, bearing, pitch] = parts;
  if (
    parts.length !== 5 ||
    !parts.every(function isNumber(part) {
      return Number.isFinite(part);
    }) ||
    longitude === undefined ||
    latitude === undefined ||
    zoom === undefined ||
    bearing === undefined ||
    pitch === undefined
  )
    return cityCamera;
  return { center: [longitude, latitude], zoom, bearing, pitch };
}

export function saveCamera<MapType extends MapLibreMap>(map: Readonly<MapType>): void {
  const { lng, lat } = map.getCenter();
  const values = [
    lng.toFixed(5),
    lat.toFixed(5),
    map.getZoom().toFixed(2),
    map.getBearing().toFixed(1),
    map.getPitch().toFixed(1),
  ];
  writeStoredValue(storageKey, values.join(","));
}
