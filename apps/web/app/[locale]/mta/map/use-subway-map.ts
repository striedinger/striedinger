import type { GeoJSONSource, Map as MapLibreMap, MapMouseEvent, Point } from "maplibre-gl";

import maplibrePackage from "maplibre-gl/package.json" with { type: "json" };
import { useEffect, useEffectEvent, useRef, useState } from "react";

import type { MapSky } from "./map-sky";
import type { FerryRoute, MapSelection, UserLocation } from "./types";

import { buildingVolumeLayerId, createMapStyle, toLightSpecification } from "./map-style";
import {
  createFerryRouteFeatures,
  createStationFeatures,
  createTrackFeatures,
  createUserLocationFeatures,
} from "./subway-map-data";
import { findVehicleAt } from "./vehicle-finder";

const newYorkCenter: [number, number] = [-73.955, 40.728];
const stationLayerId = "subway-stations";
const stationReachPixels = 8;
const hoverIntervalMilliseconds = 80;

function setSourceData<
  MapType extends MapLibreMap,
  DataType extends Parameters<GeoJSONSource["setData"]>[0],
>(map: Readonly<MapType>, sourceId: string, data: Readonly<DataType>): void {
  void map.getSource<GeoJSONSource>(sourceId)?.setData(data as DataType);
}

function findSelection<MapType extends MapLibreMap, PointType extends Point>(
  map: Readonly<MapType>,
  point: Readonly<PointType>,
): MapSelection | null {
  const vehicle = findVehicleAt(map, point);
  if (vehicle) return vehicle;
  if (!map.getLayer(stationLayerId)) return null;
  const [feature] = map.queryRenderedFeatures(
    [
      [point.x - stationReachPixels, point.y - stationReachPixels],
      [point.x + stationReachPixels, point.y + stationReachPixels],
    ],
    { layers: [stationLayerId] },
  );
  const id: unknown = feature?.properties["id"];
  return typeof id === "string" ? { kind: "station", id } : null;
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
    target.setStyle(createMapStyle(scheme, light));
    applyStaticLayers(target, selectedRoute, ferryRoutes, userLocation);
    showBuildingVolumes(target);
  });

  useEffect(
    function createMap(): () => void {
      let isCancelled = false;
      let createdMap: MapLibreMap | null = null;

      async function initializeMap<TargetType extends HTMLElement>(element: Readonly<TargetType>) {
        const maplibre = await import("maplibre-gl");
        if (isCancelled) return;
        maplibre.setWorkerUrl(
          `/vendor/maplibre-gl/${maplibrePackage.version}/maplibre-gl-worker.mjs`,
        );
        const instance = new maplibre.Map({
          container: element,
          style: readInitialStyle(),
          center: newYorkCenter,
          zoom: 11.2,
          minZoom: 8,
          maxZoom: 19,
          maxBounds: [
            [-74.9, 40.2],
            [-73, 41.3],
          ],
          attributionControl: false,
          maxPitch: 68,
          pixelRatio: Math.min(window.devicePixelRatio, 2),
          canvasContextAttributes: { antialias: window.devicePixelRatio < 2 },
        });
        createdMap = instance;
        instance.on("load", function handleLoad() {
          reapplyStaticLayers(instance);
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
