import GtfsRealtimeBindings from "gtfs-realtime-bindings";
import "server-only";
import { cacheLife, cacheTag } from "next/cache";

import type { FerryRoute, FerryStop, LiveFerry } from "../../app/[locale]/mta/map/types";

import { createLocalPath, findNearestOnPath } from "../../app/[locale]/mta/map/local-path";
import { toLocalPoint } from "../../app/[locale]/mta/map/local-space";
import { hasText } from "../values";
import {
  getFerrySchedule,
  getStatenIslandFerrySchedule,
  selectFerryRoutes,
} from "./ferry-schedule";
import { getPathHeading, getScheduledFerries } from "./ferry-timetable";

const oldestPositionSeconds = 300;
const maximumStops = 8;
const statenIslandColor = "#ff8330";
const statenIslandName = "Staten Island Ferry";

async function fetchFerryFeed(feed: "vehicleposition" | "tripupdate") {
  const response = await fetch(
    `https://nycferry.connexionz.net/rtt/public/utility/gtfsrealtime.aspx/${feed}`,
    {
      headers: { Accept: "application/x-protobuf", "User-Agent": "Mozilla/5.0" },
      signal: AbortSignal.timeout(8_000),
      cache: "no-store",
    },
  );
  if (!response.ok) throw new Error("NYC Ferry feed failed");
  return GtfsRealtimeBindings.transit_realtime.FeedMessage.decode(
    new Uint8Array(await response.arrayBuffer()),
  );
}

function findRouteHeading(polyline: string, longitude: number, latitude: number): number {
  const path = createLocalPath(polyline);
  const { distance } = findNearestOnPath(path, toLocalPoint([longitude, latitude]));
  return getPathHeading(path, distance);
}

async function loadNycFerries(): Promise<LiveFerry[]> {
  const [positions, updates, schedule] = await Promise.all([
    fetchFerryFeed("vehicleposition"),
    fetchFerryFeed("tripupdate").catch(function continueWithoutTimes() {
      return null;
    }),
    getFerrySchedule(),
  ]);
  const feedTime = Number(positions.header.timestamp ?? 0);
  const stopsByTrip = new Map<string, FerryStop[]>();
  for (const { tripUpdate } of updates?.entity ?? []) {
    const tripId = tripUpdate?.trip.tripId;
    if (!hasText(tripId)) continue;
    const stops: FerryStop[] = [];
    for (const stop of tripUpdate?.stopTimeUpdate ?? []) {
      const time = Number(stop.arrival?.time ?? stop.departure?.time ?? 0);
      const name = schedule.stops[stop.stopId ?? ""];
      if (hasText(name) && time >= feedTime - 30 && stops.length < maximumStops)
        stops.push([name, time]);
    }
    stopsByTrip.set(tripId, stops);
  }
  const ferries: LiveFerry[] = [];
  for (const { vehicle } of positions.entity) {
    const id = vehicle?.vehicle?.id;
    const tripId = vehicle?.trip?.tripId;
    const position = vehicle?.position;
    if (!vehicle || !hasText(id) || !hasText(tripId) || !position) continue;
    const trip = schedule.trips[tripId];
    const route = trip ? schedule.routes[trip.route] : undefined;
    const updatedAt = Number(vehicle.timestamp ?? feedTime);
    if (!trip || !route || updatedAt < feedTime - oldestPositionSeconds) continue;
    const { longitude, latitude } = position;
    ferries.push({
      id: `nyc-${id}`,
      kind: "nyc",
      route: trip.route,
      name: route.name,
      color: route.color,
      destination: trip.headsign,
      longitude,
      latitude,
      heading: findRouteHeading(schedule.shapes[trip.shape] ?? "", longitude, latitude),
      speed: position.speed ?? 0,
      updatedAt,
      stops: stopsByTrip.get(tripId) ?? [],
    });
  }
  return ferries;
}

async function loadStatenIslandFerries(nowSeconds: number): Promise<LiveFerry[]> {
  const { sailings, services } = await getStatenIslandFerrySchedule();
  return getScheduledFerries(sailings, services, nowSeconds).map(function toFerry(ferry) {
    return {
      id: `si-${ferry.sailing.id}`,
      kind: "staten-island" as const,
      route: "SIF",
      name: statenIslandName,
      color: statenIslandColor,
      destination: ferry.sailing.to,
      longitude: ferry.longitude,
      latitude: ferry.latitude,
      heading: ferry.heading,
      speed: ferry.speed,
      updatedAt: nowSeconds,
      stops: [[ferry.sailing.to, nowSeconds + ferry.arrivesIn]] as const,
    };
  });
}

function readFulfilled<ValueType>(
  results: ReadonlyArray<Readonly<PromiseSettledResult<readonly ValueType[]>>>,
): ValueType[] {
  if (
    results.every(function hasFailed(result) {
      return result.status === "rejected";
    })
  )
    throw new Error("Every ferry source failed");
  return results.flatMap(function readResult(result) {
    return result.status === "fulfilled" ? result.value : [];
  });
}

export async function getLiveFerries(): Promise<readonly LiveFerry[]> {
  "use cache";
  cacheLife({ stale: 5, revalidate: 8, expire: 60 });
  cacheTag("ferries");

  const nowSeconds = Math.floor(Date.now() / 1_000);
  return readFulfilled(
    await Promise.allSettled([loadNycFerries(), loadStatenIslandFerries(nowSeconds)]),
  );
}

async function loadNycFerryRoutes(): Promise<FerryRoute[]> {
  const schedule = await getFerrySchedule();
  const tripCounts = new Map<string, number>();
  const candidates = new Map<string, FerryRoute>();
  for (const trip of Object.values(schedule.trips)) {
    const route = schedule.routes[trip.route];
    const path = schedule.shapes[trip.shape];
    if (!route || path === undefined) continue;
    tripCounts.set(trip.shape, (tripCounts.get(trip.shape) ?? 0) + 1);
    candidates.set(trip.shape, { color: route.color, path });
  }
  const shapes = [...candidates.keys()].toSorted(function byUse(first, second) {
    return (tripCounts.get(second) ?? 0) - (tripCounts.get(first) ?? 0);
  });
  return selectFerryRoutes(
    shapes.flatMap(function toRoute(shape) {
      const candidate = candidates.get(shape);
      return candidate ? [candidate] : [];
    }),
  );
}

async function loadStatenIslandRoute(): Promise<FerryRoute[]> {
  const { sailings } = await getStatenIslandFerrySchedule();
  const path = sailings[0]?.path;
  return path === undefined ? [] : [{ color: statenIslandColor, path }];
}

export async function getFerryRoutes(): Promise<readonly FerryRoute[]> {
  return readFulfilled(await Promise.allSettled([loadNycFerryRoutes(), loadStatenIslandRoute()]));
}
