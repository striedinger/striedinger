"use client";

import { useSyncExternalStore } from "react";

import { useNow } from "./use-now";

/** Formats a date as the `YYYY-MM-DD` value of a date input, in local time. */
export function toDateKey(date: Date) {
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${date.getFullYear()}-${month}-${day}`;
}

/**
 * Today's date in the visitor's time zone as `YYYY-MM-DD`, updated when the date changes, or an
 * empty string before hydration so static pages never bake in the build date.
 */
export function useTodayIso() {
  const now = useNow(60_000);
  if (now === 0) return "";
  return toDateKey(new Date(now));
}

function subscribeToNothing() {
  return function unsubscribe() {};
}

function getBrowserTimeZone() {
  return Intl.DateTimeFormat().resolvedOptions().timeZone;
}

function getServerTimeZone() {
  return "UTC";
}

/** The visitor's IANA time zone, or `UTC` on the server. */
export function useLocalTimeZone() {
  return useSyncExternalStore(subscribeToNothing, getBrowserTimeZone, getServerTimeZone);
}
