import GtfsRealtimeBindings from "gtfs-realtime-bindings";
import "server-only";
import { cacheLife, cacheTag } from "next/cache";

import type { LiveBus } from "../../app/[locale]/mta/map/types";

import { hasText } from "../values";
import {
  formatBusId,
  formatBusRoute,
  getBusRouteColor,
  getBusRouteShapes,
  getBusStop,
} from "./bus-network";
import { matchBusToStreet } from "./bus-path";
import { getBusTile } from "./bus-tiles";
import { encodePolyline } from "./polyline";

const oldestPositionSeconds = 300;

export async function getLiveBuses(): Promise<Readonly<Record<string, readonly LiveBus[]>>> {
  "use cache";
  cacheLife({ stale: 10, revalidate: 10, expire: 60 });
  cacheTag("mta-buses");

  const response = await fetch("https://gtfsrt.prod.obanyc.com/vehiclePositions", {
    headers: { Accept: "application/x-protobuf", "User-Agent": "Mozilla/5.0" },
    signal: AbortSignal.timeout(8_000),
    cache: "no-store",
  });
  if (!response.ok) throw new Error("MTA bus feed failed");
  const message = GtfsRealtimeBindings.transit_realtime.FeedMessage.decode(
    new Uint8Array(await response.arrayBuffer()),
  );
  const feedTime = Number(message.header.timestamp ?? 0);
  const busesByTile: Record<string, LiveBus[]> = {};
  for (const { vehicle } of message.entity) {
    const id = vehicle?.vehicle?.id;
    const route = vehicle?.trip?.routeId;
    const position = vehicle?.position;
    if (!hasText(id) || !hasText(route) || !position) continue;
    const updatedAt = Number(vehicle.timestamp ?? feedTime);
    if (updatedAt < feedTime - oldestPositionSeconds) continue;
    const { longitude, latitude } = position;
    const match = matchBusToStreet(getBusRouteShapes(route), {
      longitude,
      latitude,
      bearing: position.bearing ?? null,
      direction: vehicle.trip?.directionId ?? null,
    });
    const buses = (busesByTile[getBusTile(longitude, latitude)] ??= []);
    buses.push({
      id: formatBusId(id),
      route: formatBusRoute(route),
      color: getBusRouteColor(route),
      headsign: match?.headsign ?? "",
      nextStop: getBusStop(vehicle.stopId ?? "")?.name ?? "",
      updatedAt,
      path:
        match?.path ??
        encodePolyline([
          createTail(longitude, latitude, position.bearing ?? 0),
          [longitude, latitude],
        ]),
    });
  }
  return busesByTile;
}

function createTail(
  longitude: number,
  latitude: number,
  bearing: number,
): readonly [number, number] {
  const radians = (bearing * Math.PI) / 180;
  return [longitude - Math.cos(radians) * 0.0002, latitude - Math.sin(radians) * 0.0002];
}
