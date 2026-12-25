import GtfsRealtimeBindings from "gtfs-realtime-bindings";

import type { LiveTrain, TrainStop } from "../../app/[locale]/mta/map/types";

import legs from "../../app/[locale]/mta/data/subway-legs.json";
import { hasText } from "../values";
import { normalizeRoute } from "./realtime-feed";

type FeedMessage = GtfsRealtimeBindings.transit_realtime.FeedMessage;

export interface FeedTrains {
  readonly trains: readonly LiveTrain[];
  readonly waitingTrains: readonly LiveTrain[];
  readonly updatedAt: number;
}

const predecessors: Readonly<Record<string, string>> = legs.predecessors;
const segmentSeconds: Readonly<Record<string, number>> = legs.seconds;

export function parseTrainFeed<MessageType extends FeedMessage>(
  feed: string,
  message: Readonly<MessageType>,
): FeedTrains {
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
  const waitingTrains: LiveTrain[] = [];
  for (const entity of message.entity) {
    const update = entity.tripUpdate;
    const tripId = update?.trip.tripId;
    if (!update || !hasText(tripId)) continue;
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
      if (time < updatedAt - 90) continue;
      stops.push([destination, time]);
    }
    const [firstStop] = stops;
    if (!firstStop) continue;
    const isRunning = runningTrips.has(tripId);
    const origin =
      !isRunning || stoppedStationByTrip.get(tripId) === firstStop[0]
        ? null
        : estimateOrigin(route, direction, firstStop);
    (isRunning ? trains : waitingTrains).push({
      id: `${feed}:${tripId}`,
      route,
      direction,
      destination,
      origin,
      approachStationId:
        predecessors[`${route}:${direction}:${origin?.[0] ?? firstStop[0]}`] ?? null,
      stops,
    });
  }
  return { trains, waitingTrains, updatedAt };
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
