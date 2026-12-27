import GtfsRealtimeBindings from "gtfs-realtime-bindings";
import "server-only";
import { cacheLife, cacheTag } from "next/cache";

import type { BusArrival, BusStopArrivals } from "../../app/[locale]/mta/map/types";

import { hasText } from "../values";
import {
  formatBusId,
  formatBusRoute,
  getBusHeadsign,
  getBusRouteColor,
  getBusStop,
} from "./bus-network";
import { findStopTime, serializeStopTimes } from "./bus-stop-times";

type FeedEntity = GtfsRealtimeBindings.transit_realtime.IFeedEntity;
type StopTimeUpdate = GtfsRealtimeBindings.transit_realtime.TripUpdate.IStopTimeUpdate;

interface BusTrip {
  readonly busId: string;
  readonly route: string;
  readonly direction: number | null;
  readonly stopTimes: string;
}

const maximumArrivals = 12;

async function getBusTrips(): Promise<readonly BusTrip[]> {
  "use cache";
  cacheLife({ stale: 10, revalidate: 20, expire: 90 });
  cacheTag("mta-bus-trips");

  const response = await fetch("https://gtfsrt.prod.obanyc.com/tripUpdates", {
    headers: { Accept: "application/x-protobuf", "User-Agent": "Mozilla/5.0" },
    signal: AbortSignal.timeout(8_000),
    cache: "no-store",
  });
  if (!response.ok) throw new Error("MTA bus predictions failed");
  const message = GtfsRealtimeBindings.transit_realtime.FeedMessage.decode(
    new Uint8Array(await response.arrayBuffer()),
  );
  return message.entity.flatMap(function toTrip<EntityType extends FeedEntity>({
    tripUpdate,
  }: Readonly<EntityType>): BusTrip[] {
    const busId = tripUpdate?.vehicle?.id;
    const route = tripUpdate?.trip.routeId;
    if (!hasText(busId) || !hasText(route)) return [];
    return [
      {
        busId: formatBusId(busId),
        route,
        direction: tripUpdate?.trip.directionId ?? null,
        stopTimes: serializeStopTimes(
          (tripUpdate?.stopTimeUpdate ?? []).map(function toStopTime<
            UpdateType extends StopTimeUpdate,
          >(update: Readonly<UpdateType>) {
            return [
              update.stopId ?? "",
              Number(update.arrival?.time ?? update.departure?.time ?? 0),
            ] as const;
          }),
        ),
      },
    ];
  });
}

export async function getBusStopArrivals(stopId: string): Promise<BusStopArrivals | null> {
  const stop = getBusStop(stopId);
  if (!stop) return null;
  const trips = await getBusTrips();
  const earliestSeconds = Date.now() / 1_000 - 30;
  const arrivals = trips.flatMap(function toArrival(trip): BusArrival[] {
    const arrivalSeconds = findStopTime(trip.stopTimes, stopId);
    if (arrivalSeconds === null || arrivalSeconds < earliestSeconds) return [];
    return [
      {
        busId: trip.busId,
        route: formatBusRoute(trip.route),
        color: getBusRouteColor(trip.route),
        headsign: getBusHeadsign(trip.route, trip.direction),
        arrivalSeconds,
      },
    ];
  });
  return {
    stop,
    arrivals: arrivals
      .toSorted(function byTime(first, second) {
        return first.arrivalSeconds - second.arrivalSeconds;
      })
      .slice(0, maximumArrivals),
  };
}
