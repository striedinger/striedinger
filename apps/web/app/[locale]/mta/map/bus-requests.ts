import type { LiveBus } from "./types";

import { isRecord } from "../../../../lib/values";

function isLiveBusList(value: unknown): value is LiveBus[] {
  return (
    Array.isArray(value) &&
    value.every(function isLiveBus(bus: unknown) {
      return isRecord(bus) && typeof bus["id"] === "string" && typeof bus["path"] === "string";
    })
  );
}

async function fetchBuses<SignalType extends AbortSignal>(
  href: string,
  signal: Readonly<SignalType>,
): Promise<readonly LiveBus[]> {
  const response = await fetch(href, { signal });
  if (!response.ok) throw new Error("Live buses failed to load");
  const buses: unknown = await response.json();
  if (!isLiveBusList(buses)) throw new Error("Live buses have an unexpected format");
  return buses;
}

export function fetchBusTile<SignalType extends AbortSignal>(
  tile: string,
  signal: Readonly<SignalType>,
): Promise<readonly LiveBus[]> {
  return fetchBuses(`/live-buses/${tile}.json`, signal);
}

export async function fetchBusById<SignalType extends AbortSignal>(
  busId: string,
  signal: Readonly<SignalType>,
): Promise<LiveBus | null> {
  const [bus] = await fetchBuses(`/live-buses/find/${encodeURIComponent(busId)}.json`, signal);
  return bus ?? null;
}
