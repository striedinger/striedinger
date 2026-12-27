import "server-only";
import type { BusStop } from "../../app/[locale]/mta/map/types";
import type { BusShape } from "./bus-path";

import busRoutes from "../../app/[locale]/mta/data/bus-routes.json";

interface BusRoute {
  readonly color: string;
  readonly shapes: readonly BusShape[];
}

const defaultColor = "#0039a6";
const routes = new Map<string, BusRoute>(Object.entries(busRoutes.routes));

const busStops: ReadonlyMap<string, BusStop> = new Map(
  busRoutes.stops.split("\n").map(function toEntry(line) {
    const [id = "", name = "", longitude = "", latitude = ""] = line.split("\t");
    return [id, { id, name, longitude: Number(longitude), latitude: Number(latitude) }] as const;
  }),
);

export function getBusStop(id: string): BusStop | undefined {
  return busStops.get(id);
}

export function listBusStops(): BusStop[] {
  return [...busStops.values()].filter(function hasPlace(stop) {
    return stop.longitude !== 0;
  });
}

export function getBusRouteShapes(route: string): readonly BusShape[] {
  return routes.get(route)?.shapes ?? [];
}

export function getBusRouteColor(route: string): string {
  return routes.get(route)?.color ?? defaultColor;
}

export function getBusHeadsign(route: string, direction: number | null): string {
  const shapes = getBusRouteShapes(route);
  const shape = shapes.find(function runsThisWay(candidate) {
    return candidate.direction === direction;
  });
  return shape?.headsign ?? "";
}

export function formatBusRoute(route: string): string {
  return route.replace("+", "-SBS");
}

export function formatBusId(id: string): string {
  return id.replace(/^MTA ?/u, "").replaceAll(" ", "");
}
