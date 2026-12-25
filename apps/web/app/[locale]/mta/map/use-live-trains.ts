import { useEffect, useState } from "react";

import type { LiveTrainSnapshot } from "./types";

import { decodeSnapshot } from "../../../../lib/mta/snapshot-text";
import { createTrainGapFiller } from "./train-gaps";

export interface LiveTrainState {
  readonly latestSnapshot: LiveTrainSnapshot | null;
  readonly isRefreshing: boolean;
  readonly isStale: boolean;
}

const refreshMilliseconds = 20_000;
const requestMilliseconds = 12_000;
const oldestDataMilliseconds = 45_000;

async function fetchSnapshot<SignalType extends AbortSignal>(
  signal: Readonly<SignalType>,
): Promise<LiveTrainSnapshot | null> {
  try {
    const response = await fetch("/live-trains.txt", {
      signal: AbortSignal.any([signal, AbortSignal.timeout(requestMilliseconds)]),
    });
    return response.ok ? decodeSnapshot(await response.text()) : null;
  } catch {
    return null;
  }
}

export function useLiveTrains(): LiveTrainState {
  const [state, setState] = useState<LiveTrainState>({
    latestSnapshot: null,
    isRefreshing: false,
    isStale: false,
  });

  useEffect(function followTrains() {
    const controller = new AbortController();
    const gapFiller = createTrainGapFiller();
    let newestTime = 0;
    let timeoutId: number | undefined;
    let isLoading = false;
    let lastSuccessTime = Date.now();

    async function refresh() {
      window.clearTimeout(timeoutId);
      if (isLoading || document.visibilityState !== "visible") return;
      isLoading = true;
      setState(function showRefreshing(previous) {
        return { ...previous, isRefreshing: true };
      });
      const loadedSnapshot = await fetchSnapshot(controller.signal);
      isLoading = false;
      if (controller.signal.aborted) return;
      if (loadedSnapshot) lastSuccessTime = Date.now();
      const isNewer = loadedSnapshot !== null && loadedSnapshot.updatedAt >= newestTime;
      const snapshot = isNewer ? gapFiller.fill(loadedSnapshot) : null;
      newestTime = snapshot?.updatedAt ?? newestTime;
      const isStale = Date.now() - lastSuccessTime > oldestDataMilliseconds;
      setState(function keepNewestSnapshot({ latestSnapshot }) {
        return {
          latestSnapshot: snapshot ?? latestSnapshot,
          isRefreshing: false,
          isStale,
        };
      });
      timeoutId = window.setTimeout(startRefresh, refreshMilliseconds);
    }

    function startRefresh() {
      void refresh();
    }

    function handleReturn() {
      if (Date.now() - lastSuccessTime >= refreshMilliseconds) {
        startRefresh();
        return;
      }
      window.clearTimeout(timeoutId);
      timeoutId = window.setTimeout(startRefresh, refreshMilliseconds);
    }

    timeoutId = window.setTimeout(startRefresh, refreshMilliseconds);
    document.addEventListener("visibilitychange", handleReturn);
    window.addEventListener("online", startRefresh);
    return function stopFollowing() {
      controller.abort();
      window.clearTimeout(timeoutId);
      document.removeEventListener("visibilitychange", handleReturn);
      window.removeEventListener("online", startRefresh);
    };
  }, []);

  return state;
}
