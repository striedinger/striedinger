"use client";

import { useSyncExternalStore } from "react";

const minuteMilliseconds = 60_000;
let currentTime: number | null = null;

function subscribeToMinutes(onChange: () => void) {
  if (currentTime !== null && Date.now() - currentTime >= minuteMilliseconds) {
    currentTime = Date.now();
    onChange();
  }
  const interval = window.setInterval(function advanceTime() {
    currentTime = Date.now();
    onChange();
  }, minuteMilliseconds);
  return function stopAdvancingTime() {
    window.clearInterval(interval);
  };
}

function readCurrentTime() {
  currentTime ??= Date.now();
  return currentTime;
}

function readServerTime() {
  return 0;
}

export function useCurrentTime() {
  return useSyncExternalStore(subscribeToMinutes, readCurrentTime, readServerTime);
}
