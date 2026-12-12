import { useSyncExternalStore } from "react";

const historyChangeEvent = "test-history-change";
let isHistoryPatched = false;

function patchHistory() {
  if (isHistoryPatched) return;
  isHistoryPatched = true;
  for (const method of ["pushState", "replaceState"] as const) {
    const original = window.history[method].bind(window.history);
    window.history[method] = function updateHistory<Destination extends URL>(
      data: unknown,
      unused: string,
      url?: string | Readonly<Destination> | null,
    ) {
      original(data, unused, url);
      window.dispatchEvent(new Event(historyChangeEvent));
    };
  }
}

function subscribeToLocation(onChange: () => void) {
  window.addEventListener(historyChangeEvent, onChange);
  window.addEventListener("popstate", onChange);
  return function unsubscribeFromLocation() {
    window.removeEventListener(historyChangeEvent, onChange);
    window.removeEventListener("popstate", onChange);
  };
}

function readPathname() {
  return window.location.pathname;
}

export function useHistoryPathname() {
  patchHistory();
  return useSyncExternalStore(subscribeToLocation, readPathname, readPathname);
}
