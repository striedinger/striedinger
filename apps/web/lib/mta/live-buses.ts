import GtfsRealtimeBindings from "gtfs-realtime-bindings";
import "server-only";
import { cacheLife, cacheTag } from "next/cache";

import type { LiveBus } from "../../app/[locale]/mta/map/types";

import busRoutes from "../../app/[locale]/mta/data/bus-routes.json";
import { hasText } from "../values";
import { matchBusToStreet, type BusShape } from "./bus-path";
import { getBusTile } from "./bus-tiles";
import { encodePolyline } from "./polyline";

interface BusRoute {
  readonly color: string;
  readonly shapes: readonly BusShape[];
}

const oldestPositionSeconds = 300;
const defaultColor = "#0039a6";
const routes = new Map<string, BusRoute>(Object.entries(busRoutes.routes));
const stopNames = new Map(
  busRoutes.stops.split("\n").map(function toEntry(line) {
    const [id = "", name = ""] = line.split("\t");
    return [id, name] as const;
  }),
);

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
    const details = routes.get(route);
    const match = matchBusToStreet(details?.shapes ?? [], {
      longitude,
      latitude,
      bearing: position.bearing ?? null,
      direction: vehicle.trip?.directionId ?? null,
    });
    const buses = (busesByTile[getBusTile(longitude, latitude)] ??= []);
    buses.push({
      id: id.replace(/^MTA ?/u, "").replaceAll(" ", ""),
      route: route.replace("+", "-SBS"),
      color: details?.color ?? defaultColor,
      headsign: match?.headsign ?? "",
      nextStop: stopNames.get(vehicle.stopId ?? "") ?? "",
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
