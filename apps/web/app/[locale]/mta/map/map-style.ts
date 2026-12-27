import type {
  DataDrivenPropertyValueSpecification,
  ExpressionSpecification,
  LayerSpecification,
  LightSpecification,
  Map as MapLibreMap,
  StyleSpecification,
} from "maplibre-gl";

export const buildingVolumeLayerId = "building-volume";

export type MapColorScheme = "light" | "dark";

export interface MapLight {
  readonly anchor: "map" | "viewport";
  readonly color: string;
  readonly intensity: number;
  readonly position: readonly [radius: number, azimuth: number, polar: number];
}

interface MapPalette {
  readonly land: string;
  readonly urban: string;
  readonly park: string;
  readonly water: string;
  readonly waterLabel: string;
  readonly building: string;
  readonly buildingOutline: string;
  readonly buildingWall: string;
  readonly buildingTower: string;
  readonly minorRoad: string;
  readonly majorRoad: string;
  readonly roadCasing: string;
  readonly highway: string;
  readonly highwayCasing: string;
  readonly rail: string;
  readonly label: string;
  readonly secondaryLabel: string;
  readonly labelHalo: string;
  readonly boundary: string;
  readonly station: string;
  readonly stationStroke: string;
}

const palettes: Readonly<Record<MapColorScheme, MapPalette>> = {
  light: {
    land: "#f8f9fa",
    urban: "#f1f3f4",
    park: "#c8ecd2",
    water: "#90daee",
    waterLabel: "#3d84a8",
    building: "#e8eaed",
    buildingOutline: "#dadce0",
    buildingWall: "#eceff3",
    buildingTower: "#d9e4f0",
    minorRoad: "#ffffff",
    majorRoad: "#ffffff",
    roadCasing: "#dadce0",
    highway: "#fde293",
    highwayCasing: "#f3c860",
    rail: "#c4c7cc",
    label: "#3c4043",
    secondaryLabel: "#70757a",
    labelHalo: "#ffffff",
    boundary: "#9aa0a6",
    station: "#ffffff",
    stationStroke: "#3c4043",
  },
  dark: {
    land: "#1f2023",
    urban: "#25272b",
    park: "#1e3a2b",
    water: "#0f2a3d",
    waterLabel: "#6fa3c2",
    building: "#2d2f33",
    buildingOutline: "#36383d",
    buildingWall: "#3a3d43",
    buildingTower: "#46505f",
    minorRoad: "#3a3d42",
    majorRoad: "#474a50",
    roadCasing: "#2a2c30",
    highway: "#6b5a2e",
    highwayCasing: "#4a3f22",
    rail: "#4a4d52",
    label: "#e8eaed",
    secondaryLabel: "#9aa0a6",
    labelHalo: "#1f2023",
    boundary: "#5f6368",
    station: "#202124",
    stationStroke: "#e8eaed",
  },
};

const regularFont = ["Noto Sans Regular"];
const boldFont = ["Noto Sans Bold"];
const localizedName: ExpressionSpecification = [
  "coalesce",
  ["get", "name:en"],
  ["get", "name:latin"],
  ["get", "name"],
];

function zoomRamp(
  stops: ReadonlyArray<readonly [number, number]>,
): DataDrivenPropertyValueSpecification<number> {
  return ["interpolate", ["exponential", 1.5], ["zoom"], ...stops.flat()];
}

function roadLineLayer(
  id: string,
  classes: readonly string[],
  color: string,
  widths: ReadonlyArray<readonly [number, number]>,
  minzoom: number,
): LayerSpecification {
  return {
    id,
    type: "line",
    source: "basemap",
    "source-layer": "transportation",
    minzoom,
    filter: ["in", ["get", "class"], ["literal", classes]],
    layout: { "line-cap": "round", "line-join": "round" },
    paint: { "line-color": color, "line-width": zoomRamp(widths) },
  };
}

function roadLayers(palette: MapPalette): LayerSpecification[] {
  const minorClasses = ["minor", "service", "track"];
  const majorClasses = ["primary", "secondary", "tertiary", "trunk"];
  const highwayClasses = ["motorway"];
  return [
    roadLineLayer(
      "road-minor-casing",
      minorClasses,
      palette.roadCasing,
      [
        [13, 1],
        [16, 7],
        [20, 34],
      ],
      13,
    ),
    roadLineLayer(
      "road-major-casing",
      majorClasses,
      palette.roadCasing,
      [
        [8, 0.8],
        [12, 3],
        [16, 13],
        [20, 44],
      ],
      8,
    ),
    roadLineLayer(
      "road-highway-casing",
      highwayClasses,
      palette.highwayCasing,
      [
        [6, 1],
        [12, 4],
        [16, 15],
        [20, 48],
      ],
      6,
    ),
    roadLineLayer(
      "road-minor",
      minorClasses,
      palette.minorRoad,
      [
        [13, 0.5],
        [16, 5.5],
        [20, 30],
      ],
      13,
    ),
    roadLineLayer(
      "road-major",
      majorClasses,
      palette.majorRoad,
      [
        [8, 0.5],
        [12, 2],
        [16, 11],
        [20, 40],
      ],
      8,
    ),
    roadLineLayer(
      "road-highway",
      highwayClasses,
      palette.highway,
      [
        [6, 0.6],
        [12, 3],
        [16, 12.5],
        [20, 44],
      ],
      6,
    ),
  ];
}

function getTrackCasingOpacity(isUnderground: boolean): number {
  return isUnderground ? 0 : 0.85;
}

function getTrackLineOpacity(isUnderground: boolean): ExpressionSpecification {
  return [
    "case",
    ["boolean", ["get", "muted"], false],
    isUnderground ? 0.1 : 0.18,
    isUnderground ? 0.4 : 1,
  ];
}

function getTrackLineWidth(isUnderground: boolean) {
  return zoomRamp(
    isUnderground
      ? [
          [13, 1.5],
          [17, 2],
        ]
      : [
          [9, 1.2],
          [13, 3],
          [16, 6],
          [17, 3],
        ],
  );
}

export function showTracksUnderground<MapType extends MapLibreMap>(
  map: Readonly<MapType>,
  isUnderground: boolean,
): void {
  if (!map.getLayer("subway-tracks")) return;
  map.setPaintProperty(
    "subway-tracks-casing",
    "line-opacity",
    getTrackCasingOpacity(isUnderground),
  );
  map.setPaintProperty("subway-tracks", "line-opacity", getTrackLineOpacity(isUnderground));
  map.setPaintProperty("subway-tracks", "line-width", getTrackLineWidth(isUnderground));
}

export function toLightSpecification(light: MapLight): LightSpecification {
  const [radius, azimuth, polar] = light.position;
  return { ...light, position: [radius, azimuth, polar] };
}

export function createMapStyle(scheme: MapColorScheme, light: MapLight): StyleSpecification {
  const palette = palettes[scheme];
  return {
    version: 8,
    light: toLightSpecification(light),
    glyphs: "https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf",
    sources: {
      basemap: { type: "vector", url: "https://tiles.openfreemap.org/planet" },
      tracks: { type: "geojson", data: { type: "FeatureCollection", features: [] } },
      "ferry-routes": { type: "geojson", data: { type: "FeatureCollection", features: [] } },
      stations: { type: "geojson", data: { type: "FeatureCollection", features: [] } },
      "bus-stops": { type: "geojson", data: { type: "FeatureCollection", features: [] } },
      highlight: { type: "geojson", data: { type: "FeatureCollection", features: [] } },
      "user-location": { type: "geojson", data: { type: "FeatureCollection", features: [] } },
    },
    layers: [
      { id: "background", type: "background", paint: { "background-color": palette.land } },
      {
        id: "landuse-urban",
        type: "fill",
        source: "basemap",
        "source-layer": "landuse",
        filter: [
          "in",
          ["get", "class"],
          ["literal", ["residential", "commercial", "industrial", "retail"]],
        ],
        paint: { "fill-color": palette.urban },
      },
      {
        id: "park",
        type: "fill",
        source: "basemap",
        "source-layer": "park",
        paint: { "fill-color": palette.park },
      },
      {
        id: "landcover-green",
        type: "fill",
        source: "basemap",
        "source-layer": "landcover",
        filter: ["in", ["get", "class"], ["literal", ["grass", "wood", "farmland"]]],
        paint: { "fill-color": palette.park, "fill-opacity": 0.8 },
      },
      {
        id: "water",
        type: "fill",
        source: "basemap",
        "source-layer": "water",
        paint: { "fill-color": palette.water },
      },
      {
        id: "building",
        type: "fill",
        source: "basemap",
        "source-layer": "building",
        minzoom: 15,
        paint: {
          "fill-color": palette.building,
          "fill-outline-color": palette.buildingOutline,
          "fill-opacity": ["interpolate", ["linear"], ["zoom"], 15, 0, 16, 1],
        },
      },
      ...roadLayers(palette),
      {
        id: "rail",
        type: "line",
        source: "basemap",
        "source-layer": "transportation",
        minzoom: 12,
        filter: ["==", ["get", "class"], "rail"],
        paint: { "line-color": palette.rail, "line-width": 1, "line-dasharray": [3, 3] },
      },
      {
        id: "boundary",
        type: "line",
        source: "basemap",
        "source-layer": "boundary",
        filter: ["<=", ["get", "admin_level"], 4],
        paint: { "line-color": palette.boundary, "line-width": 1, "line-dasharray": [4, 2] },
      },
      {
        id: buildingVolumeLayerId,
        type: "fill-extrusion",
        source: "basemap",
        "source-layer": "building",
        minzoom: 14.5,
        layout: { visibility: "none" },
        paint: {
          "fill-extrusion-color": [
            "interpolate",
            ["linear"],
            ["coalesce", ["get", "render_height"], 6],
            0,
            palette.building,
            60,
            palette.buildingWall,
            260,
            palette.buildingTower,
          ],
          "fill-extrusion-height": [
            "interpolate",
            ["linear"],
            ["zoom"],
            14.5,
            0,
            15.5,
            ["coalesce", ["get", "render_height"], 6],
          ],
          "fill-extrusion-base": ["coalesce", ["get", "render_min_height"], 0],
          "fill-extrusion-opacity": 0.6,
        },
      },
      {
        id: "ferry-routes",
        type: "line",
        source: "ferry-routes",
        layout: { "line-join": "round" },
        paint: {
          "line-color": ["get", "color"],
          "line-opacity": 0.6,
          "line-width": zoomRamp([
            [9, 1],
            [13, 1.8],
            [17, 3],
          ]),
          "line-dasharray": [3, 2.5],
        },
      },
      {
        id: "journey-glow",
        type: "line",
        source: "highlight",
        filter: ["==", ["get", "kind"], "leg"],
        layout: { "line-cap": "round", "line-join": "round" },
        paint: {
          "line-color": ["get", "color"],
          "line-opacity": scheme === "dark" ? 0.5 : 0.34,
          "line-blur": 2,
          "line-width": zoomRamp([
            [9, 9],
            [13, 16],
            [16, 26],
            [18, 40],
          ]),
          "line-offset": [
            "interpolate",
            ["exponential", 1.5],
            ["zoom"],
            9,
            ["*", ["get", "offset"], 1.2],
            13,
            ["*", ["get", "offset"], 3],
            16,
            ["*", ["get", "offset"], 6],
            17,
            ["*", ["get", "offset"], 3],
          ],
        },
      },
      {
        id: "subway-tracks-casing",
        type: "line",
        source: "tracks",
        layout: { "line-cap": "round", "line-join": "round" },
        paint: {
          "line-color": palette.labelHalo,
          "line-opacity": getTrackCasingOpacity(false),
          "line-width": zoomRamp([
            [9, 2],
            [13, 5],
            [16, 10],
            [17, 5],
          ]),
          "line-offset": [
            "interpolate",
            ["exponential", 1.5],
            ["zoom"],
            9,
            ["*", ["get", "offset"], 1.2],
            13,
            ["*", ["get", "offset"], 3],
            16,
            ["*", ["get", "offset"], 6],
            17,
            ["*", ["get", "offset"], 3],
          ],
        },
      },
      {
        id: "subway-tracks",
        type: "line",
        source: "tracks",
        layout: { "line-cap": "round", "line-join": "round" },
        paint: {
          "line-color": ["get", "color"],
          "line-opacity": getTrackLineOpacity(false),
          "line-width": getTrackLineWidth(false),
          "line-offset": [
            "interpolate",
            ["exponential", 1.5],
            ["zoom"],
            9,
            ["*", ["get", "offset"], 1.2],
            13,
            ["*", ["get", "offset"], 3],
            16,
            ["*", ["get", "offset"], 6],
            17,
            ["*", ["get", "offset"], 3],
          ],
        },
      },
      {
        id: "road-label",
        type: "symbol",
        source: "basemap",
        "source-layer": "transportation_name",
        minzoom: 13,
        filter: ["!=", ["get", "class"], "ferry"],
        layout: {
          "symbol-placement": "line",
          "text-field": localizedName,
          "text-font": regularFont,
          "text-size": zoomRamp([
            [13, 10],
            [17, 13],
          ]),
        },
        paint: {
          "text-color": palette.secondaryLabel,
          "text-halo-color": palette.labelHalo,
          "text-halo-width": 1.5,
        },
      },
      {
        id: "water-label",
        type: "symbol",
        source: "basemap",
        "source-layer": "water_name",
        layout: {
          "text-field": localizedName,
          "text-font": ["Noto Sans Italic"],
          "text-size": 13,
          "symbol-placement": "point",
        },
        paint: {
          "text-color": palette.waterLabel,
          "text-halo-color": palette.labelHalo,
          "text-halo-width": 1,
        },
      },
      {
        id: "place-neighborhood",
        type: "symbol",
        source: "basemap",
        "source-layer": "place",
        minzoom: 12,
        filter: ["in", ["get", "class"], ["literal", ["suburb", "quarter", "neighbourhood"]]],
        layout: {
          "text-field": localizedName,
          "text-font": regularFont,
          "text-size": 11,
          "text-transform": "uppercase",
          "text-letter-spacing": 0.08,
          "text-max-width": 7,
        },
        paint: {
          "text-color": palette.secondaryLabel,
          "text-halo-color": palette.labelHalo,
          "text-halo-width": 1.5,
        },
      },
      {
        id: "place-city",
        type: "symbol",
        source: "basemap",
        "source-layer": "place",
        filter: ["in", ["get", "class"], ["literal", ["city", "town", "borough"]]],
        layout: {
          "text-field": localizedName,
          "text-font": boldFont,
          "text-size": zoomRamp([
            [8, 12],
            [13, 17],
          ]),
        },
        paint: {
          "text-color": palette.label,
          "text-halo-color": palette.labelHalo,
          "text-halo-width": 1.5,
        },
      },
      {
        id: "selected-station",
        type: "circle",
        source: "highlight",
        filter: ["==", ["get", "kind"], "station"],
        paint: {
          "circle-color": ["get", "color"],
          "circle-opacity": 0.2,
          "circle-stroke-color": ["get", "color"],
          "circle-stroke-width": 2.5,
          "circle-radius": zoomRamp([
            [10, 9],
            [16, 17],
          ]),
        },
      },
      {
        id: "bus-stops",
        type: "circle",
        source: "bus-stops",
        minzoom: 15,
        paint: {
          "circle-color": palette.station,
          "circle-stroke-color": "#0a7aff",
          "circle-stroke-width": zoomRamp([
            [15, 1.2],
            [18, 2.5],
          ]),
          "circle-radius": zoomRamp([
            [15, 2.5],
            [18, 6],
          ]),
        },
      },
      {
        id: "subway-stations",
        type: "circle",
        source: "stations",
        minzoom: 11.5,
        paint: {
          "circle-color": palette.station,
          "circle-stroke-color": palette.stationStroke,
          "circle-stroke-width": zoomRamp([
            [12, 1],
            [16, 2],
          ]),
          "circle-radius": zoomRamp([
            [12, 2.5],
            [16, 6],
          ]),
          "circle-opacity": ["case", ["boolean", ["get", "muted"], false], 0.3, 1],
          "circle-stroke-opacity": ["case", ["boolean", ["get", "muted"], false], 0.3, 1],
        },
      },
      {
        id: "journey-stops",
        type: "circle",
        source: "highlight",
        filter: ["==", ["get", "kind"], "stop"],
        paint: {
          "circle-color": palette.station,
          "circle-stroke-color": ["get", "color"],
          "circle-stroke-width": zoomRamp([
            [10, 1.5],
            [16, 3],
          ]),
          "circle-radius": zoomRamp([
            [10, 2.5],
            [16, 6.5],
          ]),
        },
      },
      {
        id: "subway-station-labels",
        type: "symbol",
        source: "stations",
        minzoom: 13.5,
        filter: [
          "all",
          ["!", ["boolean", ["get", "muted"], false]],
          ["boolean", ["get", "labeled"], true],
        ],
        layout: {
          "text-field": ["get", "name"],
          "text-font": boldFont,
          "text-size": zoomRamp([
            [13.5, 11],
            [17, 14],
          ]),
          "text-variable-anchor": ["left", "right", "top", "bottom"],
          "text-radial-offset": 0.8,
          "text-max-width": 9,
          "text-optional": true,
        },
        paint: {
          "text-color": palette.label,
          "text-halo-color": palette.labelHalo,
          "text-halo-width": 1.5,
        },
      },
      {
        id: "user-location-accuracy",
        type: "circle",
        source: "user-location",
        paint: {
          "circle-color": "#4285f4",
          "circle-opacity": 0.14,
          "circle-radius": [
            "interpolate",
            ["exponential", 2],
            ["zoom"],
            10,
            ["max", 8, ["/", ["get", "accuracy"], 152]],
            20,
            ["max", 8, ["/", ["get", "accuracy"], 0.149]],
          ],
        },
      },
      {
        id: "user-location",
        type: "circle",
        source: "user-location",
        paint: {
          "circle-color": "#4285f4",
          "circle-radius": 7,
          "circle-stroke-color": "#ffffff",
          "circle-stroke-width": 2.5,
        },
      },
    ],
  };
}
