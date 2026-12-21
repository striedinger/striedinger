import GtfsRealtimeBindings from "gtfs-realtime-bindings";
import "server-only";
import { cacheLife, cacheTag } from "next/cache";

import type { LiveTrain, LiveTrainSnapshot, TrainStop } from "../../app/[locale]/mta/map/types";

import legs from "../../app/[locale]/mta/data/subway-legs.json";
import { hasText } from "../values";
import { fetchRealtimeFeed, normalizeRoute } from "./realtime-feed";

const realtimeFeeds = [
  "gtfs",
  "gtfs-ace",
  "gtfs-bdfm",
  "gtfs-g",
  "gtfs-jz",
  "gtfs-nqrw",
  "gtfs-l",
  "gtfs-si",
] as const;

const maximumStopsPerTrain = 14;
const predecessors: Readonly<Record<string, string>> = legs.predecessors;
const segmentSeconds: Readonly<Record<string, number>> = legs.seconds;

export async function getLiveTrains(): Promise<LiveTrainSnapshot> {
  const feedResults = await Promise.all(
    realtimeFeeds.map(function loadFeed(feed) {
      return loadFeedTrains(feed).catch(function markUnavailableFeed() {
        return null;
      });
    }),
  );
  const loadedFeeds = feedResults.filter(function isLoaded<ResultType extends FeedTrains>(
    result: Readonly<ResultType> | null,
  ) {
    return result !== null;
  });
  if (loadedFeeds.length === 0) throw new Error("Every MTA realtime feed failed");
  return {
    trains: loadedFeeds.flatMap(function collectTrains<ResultType extends FeedTrains>(
      result: Readonly<ResultType>,
    ) {
      return result.trains;
    }),
    updatedAt: Math.max(
      ...loadedFeeds.map(function readTimestamp<ResultType extends FeedTrains>(
        result: Readonly<ResultType>,
      ) {
        return result.updatedAt;
      }),
    ),
    isComplete: loadedFeeds.length === realtimeFeeds.length,
  };
}

interface FeedTrains {
  readonly trains: LiveTrain[];
  readonly updatedAt: number;
}

async function loadFeedTrains(feed: string): Promise<FeedTrains> {
  "use cache";
  cacheLife({ stale: 10, revalidate: 15, expire: 60 });
  cacheTag("mta-trains", `mta-trains:${feed}`);

  const message = await fetchRealtimeFeed(feed);
  const updatedAt = Number(message.header.timestamp ?? 0);
  const stoppedStationByTrip = new Map<string, string>();
  const runningTrips = new Set<string>();
  for (const entity of message.entity) {
    const tripId = entity.vehicle?.trip?.tripId;
    if (!hasText(tripId)) continue;
    runningTrips.add(tripId);
    const stopId = entity.vehicle?.stopId;
    if (
      entity.vehicle?.currentStatus ===
        GtfsRealtimeBindings.transit_realtime.VehiclePosition.VehicleStopStatus.STOPPED_AT &&
      hasText(stopId)
    )
      stoppedStationByTrip.set(tripId, stopId.replace(/[NS]$/u, ""));
  }

  const trains: LiveTrain[] = [];
  for (const entity of message.entity) {
    const update = entity.tripUpdate;
    const tripId = update?.trip.tripId;
    if (!update || !hasText(tripId) || !runningTrips.has(tripId)) continue;
    const route = normalizeRoute(update.trip.routeId?.replace(/X$/u, "") ?? "");
    if (!route) continue;
    const stops: TrainStop[] = [];
    let direction: "N" | "S" = "N";
    let destination = "";
    for (const stopUpdate of update.stopTimeUpdate ?? []) {
      const stopId = stopUpdate.stopId;
      const time = Number(stopUpdate.arrival?.time ?? stopUpdate.departure?.time ?? 0);
      if (!hasText(stopId) || !Number.isFinite(time) || time <= 0) continue;
      if (stops.length === 0) direction = stopId.endsWith("S") ? "S" : "N";
      destination = stopId.replace(/[NS]$/u, "");
      if (time < updatedAt - 90 || stops.length >= maximumStopsPerTrain) continue;
      stops.push([destination, time]);
    }
    const [firstStop] = stops;
    if (!firstStop) continue;
    const origin =
      stoppedStationByTrip.get(tripId) === firstStop[0]
        ? null
        : estimateOrigin(route, direction, firstStop);
    trains.push({
      id: `${feed}:${entity.id}`,
      route,
      direction,
      destination,
      origin,
      approachStationId:
        predecessors[`${route}:${direction}:${origin?.[0] ?? firstStop[0]}`] ?? null,
      stops,
    });
  }
  return { trains, updatedAt };
}

function estimateOrigin(
  route: string,
  direction: "N" | "S",
  firstStop: TrainStop,
): TrainStop | null {
  const previousStation = predecessors[`${route}:${direction}:${firstStop[0]}`];
  if (!hasText(previousStation)) return null;
  const key =
    previousStation < firstStop[0]
      ? `${previousStation}|${firstStop[0]}`
      : `${firstStop[0]}|${previousStation}`;
  const seconds = segmentSeconds[key];
  if (seconds === undefined) return null;
  return [previousStation, firstStop[1] - seconds];
}
