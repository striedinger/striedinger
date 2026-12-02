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

/** This device's time zone, such as `Europe/Paris`; `UTC` on the server and during hydration. */
export function useLocalTimeZone() {
  return useSyncExternalStore(subscribeToNothing, readLocalTimeZone, readServerTimeZone);
}

let cachedTimeZones: readonly string[] | undefined;

/** Every IANA time zone this browser supports, with `UTC` first. */
export function listTimeZones() {
  cachedTimeZones ??= [
    "UTC",
    ...Intl.supportedValuesOf("timeZone").filter(function isNotUtc(timeZone) {
      return timeZone !== "UTC";
    }),
  ];
  return cachedTimeZones;
}
