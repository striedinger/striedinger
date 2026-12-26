import { useEffect, useEffectEvent, useState } from "react";

import type { LiveBus } from "./types";

import { fetchBusById } from "./bus-requests";

interface BusSearch {
  readonly busId: string;
  readonly status: "found" | "missing" | "error";
  readonly bus: LiveBus | null;
}

export interface LinkedBus {
  readonly status: BusSearch["status"] | "searching";
  readonly bus: LiveBus | null;
}

const requestMilliseconds = 12_000;

async function findBus<SignalType extends AbortSignal>(
  busId: string,
  signal: Readonly<SignalType>,
): Promise<BusSearch> {
  try {
    const bus = await fetchBusById(
      busId,
      AbortSignal.any([signal, AbortSignal.timeout(requestMilliseconds)]),
    );
    return { busId, status: bus ? "found" : "missing", bus };
  } catch {
    return { busId, status: "error", bus: null };
  }
}

export function useLinkedBus(
  busId: string | null,
  shownBuses: readonly LiveBus[],
  isMapReady: boolean,
  onFound: (bus: LiveBus) => void,
): LinkedBus {
  const [search, setSearch] = useState<BusSearch | null>(null);
  const focusBus = useEffectEvent(onFound);
  const isShown = useEffectEvent(function isShown(candidateId: string) {
    return shownBuses.some(function isCandidate(bus) {
      return bus.id === candidateId;
    });
  });

  useEffect(
    function openLinkedBus(): (() => void) | undefined {
      if (busId === null || !isMapReady) return undefined;
      const controller = new AbortController();
      const needsSearch = !isShown(busId);

      async function openBus(id: string) {
        const result: BusSearch = needsSearch
          ? await findBus(id, controller.signal)
          : await Promise.resolve({ busId: id, status: "missing", bus: null });
        if (controller.signal.aborted) return;
        setSearch(result);
        if (result.bus) focusBus(result.bus);
      }

      void openBus(busId);
      return function cancelSearch() {
        controller.abort();
      };
    },
    [busId, isMapReady],
  );

  return search?.busId === busId ? search : { status: "searching", bus: null };
}
