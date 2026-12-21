import GtfsRealtimeBindings from "gtfs-realtime-bindings";
import "server-only";

export async function fetchRealtimeFeed(feed: string) {
  const response = await fetch(
    `https://api-endpoint.mta.info/Dataservice/mtagtfsfeeds/nyct%2F${feed}`,
    {
      headers: { Accept: "application/x-protobuf", "User-Agent": "Mozilla/5.0" },
      signal: AbortSignal.timeout(8_000),
      cache: "no-store",
    },
  );
  if (!response.ok) throw new Error("MTA realtime feed failed");
  return GtfsRealtimeBindings.transit_realtime.FeedMessage.decode(
    new Uint8Array(await response.arrayBuffer()),
  );
}

export function normalizeRoute(route: string): string {
  return route === "GS" || route === "FS" || route === "H" ? "S" : route;
}
