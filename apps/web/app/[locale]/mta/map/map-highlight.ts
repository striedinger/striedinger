import type { Trip } from "./trip-planner";
import type { LiveTrain, LineGeometry, MapStation, PointGeometry } from "./types";

import { getRouteColor, groupRoutesByColor } from "../route-colors";
import { stationById, trackSegments } from "./subway-map-data";
import { getUpcomingStops } from "./train-positions";

interface HighlightFeature {
  readonly type: "Feature";
  readonly geometry: LineGeometry | PointGeometry;
  readonly properties: {
    readonly kind: "leg" | "stop" | "station";
    readonly color: string;
    readonly offset: number;
  };
}

const segmentByKey = new Map(
  trackSegments.map(function indexSegment(segment) {
    return [segment.key, segment];
  }),
);

function createPoint(station: MapStation, kind: "stop" | "station", color: string) {
  return {
    type: "Feature" as const,
    geometry: {
      type: "Point" as const,
      coordinates: [station.longitude, station.latitude] as [number, number],
    },
    properties: { kind, color, offset: 0 },
  };
}

function createLeg(from: MapStation, to: MapStation, route: string): HighlightFeature {
  const key = from.id < to.id ? `${from.id}|${to.id}` : `${to.id}|${from.id}`;
  const segment = segmentByKey.get(key);
  const groups = groupRoutesByColor(segment?.routes ?? []);
  const groupIndex = groups.findIndex(function hasRoute([, routes]) {
    return routes.includes(route);
  });
  const path = segment?.path ?? [
    [from.longitude, from.latitude] as const,
    [to.longitude, to.latitude] as const,
  ];
  return {
    type: "Feature",
    geometry: {
      type: "LineString",
      coordinates: path.map(function copyPoint(point): [number, number] {
        return [point[0], point[1]];
      }),
    },
    properties: {
      kind: "leg",
      color: getRouteColor(route),
      offset: groupIndex === -1 ? 0 : groupIndex - (groups.length - 1) / 2,
    },
  };
}

export function createJourneyFeatures(train: LiveTrain, nowSeconds: number): HighlightFeature[] {
  const color = getRouteColor(train.route);
  const upcomingStops = getUpcomingStops(train, nowSeconds).flatMap(function findStop([id]) {
    const station = stationById.get(id);
    return station ? [station] : [];
  });
  const [firstStop] = upcomingStops;
  if (!firstStop) return [];
  const firstIndex = train.stops.findIndex(function isFirst([id]) {
    return id === firstStop.id;
  });
  const previousId = train.stops[firstIndex - 1]?.[0] ?? train.origin?.[0];
  const previousStation = previousId === undefined ? undefined : stationById.get(previousId);
  const stations = previousStation ? [previousStation, ...upcomingStops] : upcomingStops;
  return [
    ...stations.slice(1).flatMap(function connect(station, index) {
      const from = stations[index];
      return from ? [createLeg(from, station, train.route)] : [];
    }),
    ...upcomingStops.map(function markStop(station) {
      return createPoint(station, "stop", color);
    }),
  ];
}

export function createStationHighlight(station: MapStation): HighlightFeature[] {
  return [createPoint(station, "station", "#0a84ff")];
}

export function createPlaceHighlight(longitude: number, latitude: number): HighlightFeature[] {
  return [
    {
      type: "Feature",
      geometry: { type: "Point", coordinates: [longitude, latitude] },
      properties: { kind: "station", color: "#0a84ff", offset: 0 },
    },
  ];
}

export function createTripFeatures(trip: Trip): HighlightFeature[] {
  const legs: HighlightFeature[] = [];
  const stops: HighlightFeature[] = [];
  for (const leg of trip.legs) {
    if (leg.kind !== "ride") continue;
    const stations = leg.stops.flatMap(function findStop([id]) {
      const station = stationById.get(id);
      return station ? [station] : [];
    });
    const color = getRouteColor(leg.route);
    for (const [index, station] of stations.entries()) {
      const previous = stations[index - 1];
      if (previous) legs.push(createLeg(previous, station, leg.route));
      stops.push(createPoint(station, "stop", color));
    }
  }
  return [...legs, ...stops];
}
