"use client";

import { useSyncExternalStore } from "react";

interface ClockStore {
  getSnapshot: () => number;
  subscribe: (listener: () => void) => () => void;
}

const clockStores = new Map<number, ClockStore>();

function createClockStore(intervalMilliseconds: number): ClockStore {
  const listeners = new Set<() => void>();
  let now = 0;
  let timeoutId: number | undefined;

  function tick() {
    now = Date.now();
    for (const listener of listeners) listener();
    timeoutId = window.setTimeout(tick, intervalMilliseconds - (now % intervalMilliseconds));
  }

  function start() {
    if (timeoutId === undefined && document.visibilityState !== "hidden") tick();
  }

  function stop() {
    window.clearTimeout(timeoutId);
    timeoutId = undefined;
  }

  function followVisibility() {
    if (document.visibilityState === "hidden") stop();
    else start();
  }

  return {
    getSnapshot() {
      return now;
    },
    subscribe(listener) {
      listeners.add(listener);
      if (listeners.size === 1) {
        document.addEventListener("visibilitychange", followVisibility);
        start();
      }
      return function unsubscribe() {
        listeners.delete(listener);
        if (listeners.size === 0) {
          stop();
          document.removeEventListener("visibilitychange", followVisibility);
        }
      };
    },
  };
}

function getClockStore(intervalMilliseconds: number) {
  let store = clockStores.get(intervalMilliseconds);
  if (!store) {
    store = createClockStore(intervalMilliseconds);
    clockStores.set(intervalMilliseconds, store);
  }
  return store;
}

function getServerTime() {
  return 0;
}

/**
 * The current time in epoch milliseconds, updated on each interval boundary while the page is
 * visible. It is `0` on the server and during hydration, so callers render a placeholder.
 */
export function useNow(intervalMilliseconds = 1_000) {
  const store = getClockStore(intervalMilliseconds);
  return useSyncExternalStore(store.subscribe, store.getSnapshot, getServerTime);
}
