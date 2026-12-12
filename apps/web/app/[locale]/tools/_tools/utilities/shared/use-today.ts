"use client";

import { useSyncExternalStore } from "react";

import { useNow } from "./use-now";

export function toDateKey(date: Date) {
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${date.getFullYear()}-${month}-${day}`;
}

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

export function useLocalTimeZone() {
  return useSyncExternalStore(subscribeToNothing, getBrowserTimeZone, getServerTimeZone);
}
