"use client";

import { useSyncExternalStore } from "react";

interface Clock {
  read: () => number;
  subscribe: (onChange: () => void) => () => void;
}

const clocks = new Map<number, Clock>();

function createClock(intervalMilliseconds: number): Clock {
  const listeners = new Set<() => void>();
  let now = Date.now();
  let intervalId: number | undefined;

  return {
    read() {
      return now;
    },
    subscribe(onChange) {
      listeners.add(onChange);
      if (intervalId === undefined) {
        now = Date.now();
        intervalId = window.setInterval(function tick() {
          now = Date.now();
          for (const listener of listeners) listener();
        }, intervalMilliseconds);
      }
      return function unsubscribe() {
        listeners.delete(onChange);
        if (listeners.size === 0) {
          window.clearInterval(intervalId);
          intervalId = undefined;
        }
      };
    },
  };
}

function getClock(intervalMilliseconds: number) {
  let clock = clocks.get(intervalMilliseconds);
  if (!clock) {
    clock = createClock(intervalMilliseconds);
    clocks.set(intervalMilliseconds, clock);
  }
  return clock;
}

function readServerNow() {
  return 0;
}

/**
 * The current time in epoch milliseconds, updated every interval while mounted. It is `0` on
 * the server and during hydration, so rendered times never mismatch.
 */
export function useNow(intervalMilliseconds = 1_000) {
  const clock = getClock(intervalMilliseconds);
  return useSyncExternalStore(clock.subscribe, clock.read, readServerNow);
}
