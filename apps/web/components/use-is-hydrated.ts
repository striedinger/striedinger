"use client";

import { useSyncExternalStore } from "react";

function subscribeToNothing() {
  return function unsubscribeFromNothing() {};
}

function readClientValue() {
  return true;
}

function readServerValue() {
  return false;
}

export function useIsHydrated() {
  return useSyncExternalStore(subscribeToNothing, readClientValue, readServerValue);
}
