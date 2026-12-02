"use client";

import { useSyncExternalStore } from "react";

import { useNow } from "./use-now";

function pad(value: number) {
  return String(value).padStart(2, "0");
}

/** Today's date in the visitor's time zone as `YYYY-MM-DD`, or an empty string before hydration. */
export function useTodayIso() {
  const now = useNow(60_000);
  if (now === 0) return "";
  const today = new Date(now);
  return `${today.getFullYear()}-${pad(today.getMonth() + 1)}-${pad(today.getDate())}`;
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
