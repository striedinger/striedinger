import { useEffect, useState } from "react";

import type { ServiceStatus } from "./types";

import { isRecord } from "../../../../lib/values";

export interface ServiceStatusState {
  readonly status: ServiceStatus | null;
  readonly hasFailed: boolean;
}

const refreshMilliseconds = 60_000;
const requestMilliseconds = 12_000;

function isServiceStatus(value: unknown): value is ServiceStatus {
  return isRecord(value) && Array.isArray(value["alerts"]) && Array.isArray(value["outages"]);
}

async function fetchStatus<SignalType extends AbortSignal>(
  mode: "subway" | "buses",
  signal: Readonly<SignalType>,
): Promise<ServiceStatus | null> {
  try {
    const response = await fetch(`/service-status/${mode}.json`, {
      signal: AbortSignal.any([signal, AbortSignal.timeout(requestMilliseconds)]),
    });
    const status: unknown = response.ok ? await response.json() : null;
    return isServiceStatus(status) ? status : null;
  } catch {
    return null;
  }
}

export function useServiceStatus(mode: "subway" | "buses", isEnabled: boolean): ServiceStatusState {
  const [state, setState] = useState<ServiceStatusState>({ status: null, hasFailed: false });

  useEffect(
    function followStatus(): (() => void) | undefined {
      if (!isEnabled) return undefined;
      const controller = new AbortController();
      let timeoutId: number | undefined;

      async function refresh() {
        window.clearTimeout(timeoutId);
        if (document.visibilityState !== "visible") return;
        timeoutId = window.setTimeout(startRefresh, refreshMilliseconds);
        const status = await fetchStatus(mode, controller.signal);
        if (controller.signal.aborted) return;
        setState({ status, hasFailed: status === null });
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
    [mode, isEnabled],
  );

  return state;
}
