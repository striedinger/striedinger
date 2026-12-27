import type { Map as MapLibreMap, MapMouseEvent, Point } from "maplibre-gl";

import maplibrePackage from "maplibre-gl/package.json" with { type: "json" };
import { useEffect, useEffectEvent, useRef, useState } from "react";

import type { MapSky } from "./map-sky";
import type { FerryRoute, MapSelection, UserLocation } from "./types";

import { readCamera, saveCamera } from "./map-camera";
import { setSourceData } from "./map-source";
import { buildingVolumeLayerId, createMapStyle, toLightSpecification } from "./map-style";
import {
  createFerryRouteFeatures,
  createStationFeatures,
  createTrackFeatures,
  createUserLocationFeatures,
} from "./subway-map-data";
import { findVehicleAt } from "./vehicle-finder";

const placeKinds = new Map([
  ["subway-stations", "station"],
  ["bus-stops", "stop"],
] as const);
const keptSources = ["highlight", "bus-stops"] as const;
const stationReachPixels = 8;
const hoverIntervalMilliseconds = 80;

function glide(progress: number): number {
  return 1 - (1 - progress) ** 3;
}

function findSelection<MapType extends MapLibreMap, PointType extends Point>(
  map: Readonly<MapType>,
  point: Readonly<PointType>,
): MapSelection | null {
  const vehicle = findVehicleAt(map, point);
  if (vehicle) return vehicle;
  for (const [layerId, kind] of placeKinds) {
    if (!map.getLayer(layerId)) continue;
    const [feature] = map.queryRenderedFeatures(
      [
        [point.x - stationReachPixels, point.y - stationReachPixels],
        [point.x + stationReachPixels, point.y + stationReachPixels],
      ],
      { layers: [layerId] },
    );
    const id: unknown = feature?.properties["id"];
    if (typeof id === "string") return { kind, id };
  }
  return null;
}

function applyStaticLayers<MapType extends MapLibreMap>(
  target: Readonly<MapType>,
  selectedRoute: string | null,
  ferryRoutes: readonly FerryRoute[],
  userLocation: UserLocation | null,
): void {
  setSourceData(target, "user-location", createUserLocationFeatures(userLocation));
  setSourceData(target, "ferry-routes", createFerryRouteFeatures(ferryRoutes));
  setSourceData(target, "tracks", createTrackFeatures(selectedRoute));
  setSourceData(target, "stations", createStationFeatures(selectedRoute));
}

function showBuildingVolumes<MapType extends MapLibreMap>(target: Readonly<MapType>): void {
  if (!target.getLayer(buildingVolumeLayerId)) return;
  const visibility = target.getPitch() > 5 ? "visible" : "none";
  if (target.getLayoutProperty(buildingVolumeLayerId, "visibility") !== visibility)
    target.setLayoutProperty(buildingVolumeLayerId, "visibility", visibility);
}

export function useSubwayMap<ElementType extends HTMLElement>(
  container: Readonly<ElementType> | null,
  selectedRoute: string | null,
  ferryRoutes: readonly FerryRoute[],
  userLocation: UserLocation | null,
  sky: MapSky,
  onSelect: (selection: MapSelection | null) => void,
): MapLibreMap | null {
  const [map, setMap] = useState<MapLibreMap | null>(null);
  const handleSelect = useEffectEvent(onSelect);
  const reapplyStaticLayers = useEffectEvent(function reapplyStaticLayers<
    MapType extends MapLibreMap,
  >(target: Readonly<MapType>) {
    applyStaticLayers(target, selectedRoute, ferryRoutes, userLocation);
  });

  const shownScheme = useRef(sky.scheme);
  const readInitialStyle = useEffectEvent(function readInitialStyle() {
    shownScheme.current = sky.scheme;
    return createMapStyle(sky.scheme, sky.light);
  });
  const showSky = useEffectEvent(function showSky<MapType extends MapLibreMap>(
    target: Readonly<MapType>,
    { scheme, light }: MapSky,
  ) {
    if (shownScheme.current === scheme) {
      target.setLight(toLightSpecification(light));
      return;
    }
    shownScheme.current = scheme;
    const style = createMapStyle(scheme, light);
    const shownSources = target.getStyle().sources;
    for (const id of keptSources) {
      const source = shownSources[id];
      if (source) style.sources[id] = source;
    }
    target.setStyle(style);
    applyStaticLayers(target, selectedRoute, ferryRoutes, userLocation);
    showBuildingVolumes(target);
  });

  useEffect(
    function createMap(): () => void {
      let isCancelled = false;
      let createdMap: MapLibreMap | null = null;

      function rememberCamera() {
        if (createdMap) saveCamera(createdMap);
      }

      async function initializeMap<TargetType extends HTMLElement>(element: Readonly<TargetType>) {
        const maplibre = await import("maplibre-gl");
        if (isCancelled) return;
        maplibre.setWorkerUrl(
          `/vendor/maplibre-gl/${maplibrePackage.version}/maplibre-gl-worker.mjs`,
        );
        const instance = new maplibre.Map({
          container: element,
          style: readInitialStyle(),
          ...readCamera(),
          minZoom: 8,
          maxZoom: 19,
          maxBounds: [
            [-74.9, 40.2],
            [-73, 41.3],
          ],
          attributionControl: false,
          dragPan: { linearity: 0.3, easing: glide, maxSpeed: 2_600, deceleration: 1_700 },
          maxPitch: 68,
          pixelRatio: Math.min(window.devicePixelRatio, 2),
          canvasContextAttributes: { antialias: window.devicePixelRatio < 2 },
        });
        createdMap = instance;
        document.addEventListener("visibilitychange", rememberCamera);
        instance.once("style.load", function handleLoad() {
          reapplyStaticLayers(instance);
          showBuildingVolumes(instance);
          setMap(instance);
        });
        instance.on("pitch", function handlePitch() {
          showBuildingVolumes(instance);
        });
        instance.on("click", function handleClick<
          EventType extends MapMouseEvent,
        >(event: Readonly<EventType>) {
          handleSelect(findSelection(instance, event.point));
        });
        let lastHoverTime = Number.NEGATIVE_INFINITY;
        instance.on("mousemove", function handleHover<
          EventType extends MapMouseEvent,
        >(event: Readonly<EventType>) {
          const time = performance.now();
          if (time - lastHoverTime < hoverIntervalMilliseconds || instance.isMoving()) return;
          lastHoverTime = time;
          instance.getCanvas().style.cursor = findSelection(instance, event.point) ? "pointer" : "";
        });
      }

      if (container) void initializeMap(container);
      return function removeMap() {
        isCancelled = true;
        document.removeEventListener("visibilitychange", rememberCamera);
        rememberCamera();
        createdMap?.remove();
        setMap(null);
      };
    },
    [container],
  );

  useEffect(
    function updateStaticLayers() {
      if (map) applyStaticLayers(map, selectedRoute, ferryRoutes, userLocation);
    },
    [map, selectedRoute, ferryRoutes, userLocation],
  );

  useEffect(
    function updateSky() {
      if (map) showSky(map, sky);
    },
    [map, sky],
  );

  return map;
}
