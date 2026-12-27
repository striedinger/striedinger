import GtfsRealtimeBindings from "gtfs-realtime-bindings";
import "server-only";
import { cacheLife, cacheTag } from "next/cache";

import type { ServiceAlert, ServiceStatus, StationOutage } from "../../app/[locale]/mta/map/types";

import { formatBusRoute } from "./bus-network";
import { normalizeRoute } from "./realtime-feed";
import { parseServiceAlerts } from "./service-alerts";
import { parseStationOutages } from "./station-outages";

const feedRoot = "https://api-endpoint.mta.info/Dataservice/mtagtfsfeeds";

async function fetchFeed(path: string): Promise<Response> {
  const response = await fetch(`${feedRoot}/${path}`, {
    headers: { "User-Agent": "Mozilla/5.0" },
    signal: AbortSignal.timeout(8_000),
    cache: "no-store",
  });
  if (!response.ok) throw new Error("MTA service status failed");
  return response;
}

async function loadAlerts(
  path: string,
  readRoute: (route: string) => string,
): Promise<ServiceAlert[]> {
  const response = await fetchFeed(path);
  const message = GtfsRealtimeBindings.transit_realtime.FeedMessage.decode(
    new Uint8Array(await response.arrayBuffer()),
  );
  return parseServiceAlerts(message, Date.now() / 1_000, readRoute);
}

function readSubwayRoute(route: string): string {
  return normalizeRoute(route.replace(/X$/u, ""));
}

async function loadOutages(): Promise<StationOutage[]> {
  const [outages, equipment] = await Promise.all([
    fetchFeed("nyct%2Fnyct_ene.json"),
    fetchFeed("nyct%2Fnyct_ene_equipments.json"),
  ]);
  const localNow = new Date()
    .toLocaleString("sv-SE", { timeZone: "America/New_York" })
    .replace(" ", "T");
  return parseStationOutages(await outages.json(), await equipment.json(), localNow);
}

export async function getSubwayStatus(): Promise<ServiceStatus> {
  "use cache";
  cacheLife({ stale: 30, revalidate: 60, expire: 600 });
  cacheTag("mta-subway-status");

  const [alerts, outages] = await Promise.all([
    loadAlerts("camsys%2Fsubway-alerts", readSubwayRoute),
    loadOutages().catch(function hideOutages(): StationOutage[] {
      return [];
    }),
  ]);
  return { alerts, outages };
}

export async function getBusStatus(): Promise<ServiceStatus> {
  "use cache";
  cacheLife({ stale: 30, revalidate: 60, expire: 600 });
  cacheTag("mta-bus-status");

  return { alerts: await loadAlerts("camsys%2Fbus-alerts", formatBusRoute), outages: [] };
}
