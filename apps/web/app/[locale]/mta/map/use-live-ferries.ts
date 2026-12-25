import { useEffect, useState } from "react";

import type { FerryRoute, LiveFerry } from "./types";

import { isRecord } from "../../../../lib/values";

export interface LiveFerryState {
  readonly ferries: readonly LiveFerry[];
  readonly routes: readonly FerryRoute[];
  readonly status: "off" | "loading" | "live" | "error";
}

const refreshMilliseconds = 10_000;
const oldestDataMilliseconds = 120_000;
const hiddenState: LiveFerryState = { ferries: [], routes: [], status: "off" };
const loadingState: LiveFerryState = { ferries: [], routes: [], status: "loading" };

function isLiveFerryList(value: unknown): value is LiveFerry[] {
  return (
    Array.isArray(value) &&
    value.every(function isLiveFerry(ferry: unknown) {
      return isRecord(ferry) && typeof ferry["id"] === "string" && Array.isArray(ferry["stops"]);
    })
  );
}

function isFerryRouteList(value: unknown): value is FerryRoute[] {
  return (
    Array.isArray(value) &&
    value.every(function isFerryRoute(route: unknown) {
      return isRecord(route) && typeof route["path"] === "string";
    })
  );
}

async function fetchFerryFile<SignalType extends AbortSignal>(
  file: "live" | "routes",
  signal: Readonly<SignalType>,
): Promise<unknown> {
  const response = await fetch(`/ferries/${file}.json`, { signal });
  if (!response.ok) throw new Error("Ferries failed to load");
  return response.json();
}

export function useLiveFerries(isEnabled: boolean): LiveFerryState {
  const [state, setState] = useState<LiveFerryState>(loadingState);

  useEffect(
    function followFerries(): (() => void) | undefined {
      if (!isEnabled) return undefined;
      const controller = new AbortController();
      let timeoutId: number | undefined;
      let lastSuccessTime = performance.now();
      let hasRoutes = false;

      async function loadRoutes() {
        const routes = await fetchFerryFile("routes", controller.signal);
        if (controller.signal.aborted || !isFerryRouteList(routes)) return;
        hasRoutes = true;
        setState(function addRoutes(previous) {
          return { ...previous, routes };
        });
      }

      async function loadFerries() {
        const ferries = await fetchFerryFile("live", controller.signal);
        if (controller.signal.aborted) return;
        if (!isLiveFerryList(ferries)) throw new Error("Ferries have an unexpected format");
        lastSuccessTime = performance.now();
        setState(function addFerries(previous) {
          return { ...previous, ferries, status: "live" };
        });
      }

      async function refresh() {
        window.clearTimeout(timeoutId);
        if (document.visibilityState !== "visible") return;
        const [result] = await Promise.allSettled([loadFerries(), hasRoutes ? null : loadRoutes()]);
        if (controller.signal.aborted) return;
        if (result.status === "rejected")
          setState(function keepRecentFerries(previous) {
            const isRecent = performance.now() - lastSuccessTime < oldestDataMilliseconds;
            const ferries = isRecent ? previous.ferries : [];
            return { ...previous, ferries, status: ferries.length > 0 ? "live" : "error" };
          });
        window.clearTimeout(timeoutId);
        timeoutId = window.setTimeout(startRefresh, refreshMilliseconds);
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
    [isEnabled],
  );

  return isEnabled ? state : hiddenState;
}
