import { useEffect, useEffectEvent, useState } from "react";

import type { BusStop, BusStopArrivals } from "./types";

import { isRecord } from "../../../../lib/values";

interface LoadedArrivals {
  readonly stopId: string;
  readonly result: BusStopArrivals | null;
  readonly hasFailed: boolean;
}

export interface BusArrivalsState {
  readonly result: BusStopArrivals | null;
  readonly hasFailed: boolean;
}

const refreshMilliseconds = 20_000;
const requestMilliseconds = 12_000;

function isBusStopArrivals(value: unknown): value is BusStopArrivals {
  return isRecord(value) && isRecord(value["stop"]) && Array.isArray(value["arrivals"]);
}

async function fetchArrivals<SignalType extends AbortSignal>(
  stopId: string,
  signal: Readonly<SignalType>,
): Promise<BusStopArrivals | null> {
  try {
    const response = await fetch(`/bus-arrivals/${encodeURIComponent(stopId)}.json`, {
      signal: AbortSignal.any([signal, AbortSignal.timeout(requestMilliseconds)]),
    });
    const arrivals: unknown = response.ok ? await response.json() : null;
    return isBusStopArrivals(arrivals) ? arrivals : null;
  } catch {
    return null;
  }
}

export function useBusArrivals(
  stopId: string | null,
  isMapReady: boolean,
  onFound: (stop: BusStop) => void,
): BusArrivalsState {
  const [loaded, setLoaded] = useState<LoadedArrivals | null>(null);
  const showStop = useEffectEvent(onFound);

  useEffect(
    function followArrivals(): (() => void) | undefined {
      if (stopId === null || !isMapReady) return undefined;
      const activeStopId = stopId;
      const controller = new AbortController();
      let timeoutId: number | undefined;
      let isFirst = true;

      async function refresh() {
        window.clearTimeout(timeoutId);
        if (document.visibilityState !== "visible") return;
        timeoutId = window.setTimeout(startRefresh, refreshMilliseconds);
        const result = await fetchArrivals(activeStopId, controller.signal);
        if (controller.signal.aborted) return;
        setLoaded({ stopId: activeStopId, result, hasFailed: result === null });
        if (result && isFirst) showStop(result.stop);
        isFirst = isFirst && result === null;
      }

      function startRefresh() {
        void refresh();
      }

      startRefresh();
      document.addEventListener("visibilitychange", startRefresh);
      return function stopFollowing() {
        controller.abort();
        window.clearTimeout(timeoutId);
        document.removeEventListener("visibilitychange", startRefresh);
      };
    },
    [stopId, isMapReady],
  );

  return loaded?.stopId === stopId ? loaded : { result: null, hasFailed: false };
}
