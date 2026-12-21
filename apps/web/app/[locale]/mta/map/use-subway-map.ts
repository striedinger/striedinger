import type {
  GeoJSONSource,
  Map as MapLibreMap,
  MapGeoJSONFeature,
  MapMouseEvent,
  PointLike,
} from "maplibre-gl";

import maplibrePackage from "maplibre-gl/package.json" with { type: "json" };
import { useEffect, useEffectEvent, useState } from "react";

import type { MapSelection } from "./types";

import { createMapStyle, type MapColorScheme } from "./map-style";
import { createStationFeatures, createTrackFeatures } from "./subway-map-data";
import { createTrainImage } from "./train-image";

const newYorkCenter: [number, number] = [-73.955, 40.728];
const interactiveLayers = ["trains", "subway-stations"];

export function setSourceData<
  MapType extends MapLibreMap,
  DataType extends Parameters<GeoJSONSource["setData"]>[0],
>(map: Readonly<MapType>, sourceId: string, data: Readonly<DataType>): void {
  void map.getSource<GeoJSONSource>(sourceId)?.setData(data as DataType);
}

function readColorScheme<QueryType extends MediaQueryList>(
  query: Readonly<QueryType>,
): MapColorScheme {
  return query.matches ? "dark" : "light";
}

function findSelection<FeatureType extends MapGeoJSONFeature>(
  features: ReadonlyArray<Readonly<FeatureType>>,
): MapSelection | null {
  for (const layerId of interactiveLayers) {
    const feature = features.find(function isLayerFeature(candidate) {
      return candidate.layer.id === layerId;
    });
    const id: unknown = feature?.properties["id"];
    if (typeof id === "string") return { kind: layerId === "trains" ? "train" : "station", id };
  }
  return null;
}

function applyStaticLayers<MapType extends MapLibreMap>(
  target: Readonly<MapType>,
  selectedRoute: string | null,
): void {
  setSourceData(target, "tracks", createTrackFeatures(selectedRoute));
  setSourceData(target, "stations", createStationFeatures(selectedRoute));
}

export function useSubwayMap<ElementType extends HTMLElement>(
  container: Readonly<ElementType> | null,
  selectedRoute: string | null,
  onSelect: (selection: MapSelection | null) => void,
): MapLibreMap | null {
  const [map, setMap] = useState<MapLibreMap | null>(null);
  const handleSelect = useEffectEvent(onSelect);
  const reapplyStaticLayers = useEffectEvent(function reapplyStaticLayers<
    MapType extends MapLibreMap,
  >(target: Readonly<MapType>) {
    applyStaticLayers(target, selectedRoute);
  });

  useEffect(
    function createMap(): () => void {
      let isCancelled = false;
      let createdMap: MapLibreMap | null = null;
      const colorSchemeQuery = window.matchMedia("(prefers-color-scheme: dark)");

      function updateColorScheme() {
        if (!createdMap) return;
        createdMap.setStyle(createMapStyle(readColorScheme(colorSchemeQuery)));
        reapplyStaticLayers(createdMap);
      }

      async function initializeMap<TargetType extends HTMLElement>(element: Readonly<TargetType>) {
        const maplibre = await import("maplibre-gl");
        if (isCancelled) return;
        maplibre.setWorkerUrl(
          `/vendor/maplibre-gl/${maplibrePackage.version}/maplibre-gl-worker.mjs`,
        );
        const instance = new maplibre.Map({
          container: element,
          style: createMapStyle(readColorScheme(colorSchemeQuery)),
          center: newYorkCenter,
          zoom: 11.2,
          minZoom: 8,
          maxZoom: 19,
          maxBounds: [
            [-74.9, 40.2],
            [-73, 41.3],
          ],
          attributionControl: false,
          pitchWithRotate: false,
          dragRotate: false,
        });
        instance.touchZoomRotate.disableRotation();
        createdMap = instance;
        instance.setMissingStyleImageResolver(function addTrainImage(imageId) {
          const image = createTrainImage(imageId);
          if (image && !instance.hasImage(imageId))
            instance.addImage(imageId, image.data, { pixelRatio: image.pixelRatio });
        });
        instance.on("load", function handleLoad() {
          reapplyStaticLayers(instance);
          setMap(instance);
        });
        instance.on("click", function handleClick<
          EventType extends MapMouseEvent,
        >(event: Readonly<EventType>) {
          const radius = 8;
          const box: [PointLike, PointLike] = [
            [event.point.x - radius, event.point.y - radius],
            [event.point.x + radius, event.point.y + radius],
          ];
          handleSelect(
            findSelection(instance.queryRenderedFeatures(box, { layers: interactiveLayers })),
          );
        });
        for (const layerId of interactiveLayers) {
          instance.on("mouseenter", layerId, function showPointer() {
            instance.getCanvas().style.cursor = "pointer";
          });
          instance.on("mouseleave", layerId, function resetPointer() {
            instance.getCanvas().style.cursor = "";
          });
        }
        colorSchemeQuery.addEventListener("change", updateColorScheme);
      }

      if (container) void initializeMap(container);
      return function removeMap() {
        isCancelled = true;
        colorSchemeQuery.removeEventListener("change", updateColorScheme);
        createdMap?.remove();
        setMap(null);
      };
    },
    [container],
  );

  useEffect(
    function updateStaticLayers() {
      if (map) applyStaticLayers(map, selectedRoute);
    },
    [map, selectedRoute],
  );

  return map;
}
