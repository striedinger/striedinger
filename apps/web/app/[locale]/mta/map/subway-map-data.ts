import type { TrackGeometry } from "./train-positions";
import type {
  FerryRoute,
  LineGeometry,
  MapFeatureCollection,
  MapStation,
  PointGeometry,
  TrackSegment,
  UserLocation,
} from "./types";

import { decodePolyline } from "../../../../lib/mta/polyline";
import stationRecords from "../data/stations.json";
import complexRecords from "../data/subway-complexes.json";
import segmentRecords from "../data/subway-segments.json";
import { groupRoutesByColor } from "../route-colors";
import { createTrackLayout, smoothPath } from "./track-layout";
import { createTrackGeometry } from "./train-positions";

export const subwayRoutes = [
  "1",
  "2",
  "3",
  "4",
  "5",
  "6",
  "7",
  "A",
  "C",
  "E",
  "B",
  "D",
  "F",
  "M",
  "G",
  "J",
  "Z",
  "L",
  "N",
  "Q",
  "R",
  "W",
  "S",
  "SI",
] as const;

const routeOrder = new Map<string, number>(
  subwayRoutes.map(function indexRoute(route, index) {
    return [route, index];
  }),
);

function normalizeRoute(route: string): string {
  return route === "GS" || route === "FS" || route === "H" ? "S" : route;
}

function sortRoutes(routes: Iterable<string>): string[] {
  return [...new Set(routes)].toSorted(function byLineOrder(first, second) {
    return (routeOrder.get(first) ?? 99) - (routeOrder.get(second) ?? 99);
  });
}

const mapStations: readonly MapStation[] = stationRecords.map(function normalizeStation<
  StationType extends (typeof stationRecords)[number],
>(station: Readonly<StationType>) {
  return Object.assign({}, station, { routes: sortRoutes(station.routes.map(normalizeRoute)) });
});

export const stationById: ReadonlyMap<string, MapStation> = new Map(
  mapStations.map(function indexStation(station) {
    return [station.id, station];
  }),
);

const complexByStation = new Map<string, readonly string[]>();
for (const members of complexRecords) {
  for (const stationId of members) complexByStation.set(stationId, members);
}

export function getComplexStationIds(stationId: string): readonly string[] {
  return complexByStation.get(stationId) ?? [stationId];
}

export function getComplexRoutes(stationId: string): string[] {
  return sortRoutes(
    getComplexStationIds(stationId).flatMap(function readRoutes(memberId) {
      return stationById.get(memberId)?.routes ?? [];
    }),
  );
}

function getComplexPrimaryStation(stationId: string): MapStation | undefined {
  const members = getComplexStationIds(stationId).flatMap(function findStation(memberId) {
    const station = stationById.get(memberId);
    return station ? [station] : [];
  });
  const nameCounts = new Map<string, number>();
  for (const member of members) nameCounts.set(member.name, (nameCounts.get(member.name) ?? 0) + 1);
  let primary = members[0];
  for (const member of members) {
    if ((nameCounts.get(member.name) ?? 0) > (nameCounts.get(primary?.name ?? "") ?? 0))
      primary = member;
  }
  return primary;
}

export const searchablePlaces: readonly MapStation[] = mapStations.flatMap(function toPlace<
  StationType extends MapStation,
>(station: Readonly<StationType>) {
  if (getComplexPrimaryStation(station.id)?.id !== station.id) return [];
  return [Object.assign({}, station, { routes: getComplexRoutes(station.id) })];
});

export const trackSegments: readonly TrackSegment[] = segmentRecords.map(function readSegment<
  SegmentType extends (typeof segmentRecords)[number],
>(segment: Readonly<SegmentType>) {
  return {
    key: segment.key,
    routes: sortRoutes(segment.routes),
    path: smoothPath(decodePolyline(segment.path)),
  };
});

export function getRouteBounds(route: string): [number, number, number, number] | null {
  const points = trackSegments.flatMap(function readPoints(segment) {
    return segment.routes.includes(route) ? segment.path : [];
  });
  if (points.length === 0) return null;
  let [west, south, east, north] = [180, 90, -180, -90];
  for (const [longitude, latitude] of points) {
    west = Math.min(west, longitude);
    east = Math.max(east, longitude);
    south = Math.min(south, latitude);
    north = Math.max(north, latitude);
  }
  return [west, south, east, north];
}

export const trackLayout = createTrackLayout(mapStations, trackSegments);

export const trackGeometry: TrackGeometry = createTrackGeometry(
  mapStations,
  trackSegments,
  trackLayout.localKeys,
);

export function createTrackFeatures(
  selectedRoute: string | null,
): MapFeatureCollection<LineGeometry, { color: string; offset: number; muted: boolean }> {
  return {
    type: "FeatureCollection",
    features: trackSegments.flatMap(function toFeatures(segment) {
      const colorGroups = groupRoutesByColor(segment.routes);
      return colorGroups.map(function toFeature(
        [color, routes]: readonly [string, readonly string[]],
        index,
      ) {
        return {
          type: "Feature" as const,
          geometry: {
            type: "LineString" as const,
            coordinates: segment.path.map(function copyPoint(point) {
              return [point[0], point[1]] as [number, number];
            }),
          },
          properties: {
            color,
            offset: index - (colorGroups.length - 1) / 2,
            muted: selectedRoute !== null && !routes.includes(selectedRoute),
          },
        };
      });
    }),
  };
}

export function createFerryRouteFeatures(
  routes: readonly FerryRoute[],
): MapFeatureCollection<LineGeometry, { color: string }> {
  return {
    type: "FeatureCollection",
    features: routes.map(function toFeature(route) {
      return {
        type: "Feature" as const,
        geometry: {
          type: "LineString" as const,
          coordinates: decodePolyline(route.path).map(function copyPoint(point) {
            return [point[0], point[1]] as [number, number];
          }),
        },
        properties: { color: route.color },
      };
    }),
  };
}

export function createUserLocationFeatures(
  location: UserLocation | null,
): MapFeatureCollection<PointGeometry, { accuracy: number }> {
  return {
    type: "FeatureCollection",
    features: location
      ? [
          {
            type: "Feature",
            geometry: { type: "Point", coordinates: [location.longitude, location.latitude] },
            properties: { accuracy: location.accuracy },
          },
        ]
      : [],
  };
}

export function createStationFeatures(
  selectedRoute: string | null,
): MapFeatureCollection<
  PointGeometry,
  { id: string; name: string; muted: boolean; labeled: boolean }
> {
  return {
    type: "FeatureCollection",
    features: mapStations.map(function toFeature(station) {
      return {
        type: "Feature" as const,
        geometry: {
          type: "Point" as const,
          coordinates: [station.longitude, station.latitude] as [number, number],
        },
        properties: {
          id: station.id,
          name: station.name,
          muted: selectedRoute !== null && !station.routes.includes(selectedRoute),
          labeled: getComplexPrimaryStation(station.id)?.id === station.id,
        },
      };
    }),
  };
}
