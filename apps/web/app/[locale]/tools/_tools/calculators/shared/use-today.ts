"use client";

import { useSyncExternalStore } from "react";

function subscribeToNothing() {
  return function unsubscribeFromNothing() {};
}

function getTodayKey() {
  const today = new Date();
  return toDateKey(today);
}

function getNoDate() {
  return null;
}

/** Formats a date as the `YYYY-MM-DD` value of a date input, in local time. */
export function toDateKey(date: Date) {
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${date.getFullYear()}-${month}-${day}`;
}

/**
 * Today's date as `YYYY-MM-DD` in the browser, and `null` while prerendering, so static pages
 * never bake in the build date.
 */
export function useToday() {
  return useSyncExternalStore(subscribeToNothing, getTodayKey, getNoDate);
}
