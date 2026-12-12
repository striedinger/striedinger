"use client";

import { useSyncExternalStore } from "react";

function subscribeToNothing() {
  return function unsubscribeFromNothing() {};
}

function readLocalTimeZone() {
  return Intl.DateTimeFormat().resolvedOptions().timeZone;
}

function readServerTimeZone() {
  return "UTC";
}

export function useLocalTimeZone() {
  return useSyncExternalStore(subscribeToNothing, readLocalTimeZone, readServerTimeZone);
}

let cachedTimeZones: readonly string[] | undefined;

export function listTimeZones() {
  cachedTimeZones ??= [
    "UTC",
    ...Intl.supportedValuesOf("timeZone").filter(function isNotUtc(timeZone) {
      return timeZone !== "UTC";
    }),
  ];
  return cachedTimeZones;
}
