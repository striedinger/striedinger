import { useSyncExternalStore } from "react";

function subscribeToClock(onChange: () => void) {
  const intervalId = window.setInterval(onChange, 1_000);
  return function unsubscribeFromClock() {
    window.clearInterval(intervalId);
  };
}

function readClockSeconds() {
  return Math.floor(Date.now() / 1_000);
}

function readServerClockSeconds() {
  return 0;
}

export function useClockSeconds(): number {
  return useSyncExternalStore(subscribeToClock, readClockSeconds, readServerClockSeconds);
}
