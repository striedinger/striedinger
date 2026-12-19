import { useSyncExternalStore } from "react";

const query = "(pointer: coarse)";

function subscribe(onChange: () => void) {
  const media = window.matchMedia(query);
  media.addEventListener("change", onChange);
  return function unsubscribe() {
    media.removeEventListener("change", onChange);
  };
}

function isCoarse() {
  return window.matchMedia(query).matches;
}

function isCoarseOnServer() {
  return false;
}

export function useCoarsePointer(): boolean {
  return useSyncExternalStore(subscribe, isCoarse, isCoarseOnServer);
}
