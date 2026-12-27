import { useSyncExternalStore } from "react";

import { stationById } from "./subway-map-data";

const storageKey = "mta-saved-stations";
const noStations: readonly string[] = [];
const listeners = new Set<() => void>();
let savedText: string | null = null;
let savedStations: readonly string[] = noStations;

function parseStations(text: string): readonly string[] {
  try {
    const value: unknown = JSON.parse(text);
    return Array.isArray(value)
      ? value.filter(function isStation(id): id is string {
          return typeof id === "string" && stationById.has(id);
        })
      : noStations;
  } catch {
    return noStations;
  }
}

function readStations(): readonly string[] {
  try {
    const text = window.localStorage.getItem(storageKey) ?? "[]";
    if (text !== savedText) {
      savedText = text;
      savedStations = parseStations(text);
    }
  } catch {
    return savedStations;
  }
  return savedStations;
}

function readServerStations(): readonly string[] {
  return noStations;
}

function subscribe(onChange: () => void) {
  listeners.add(onChange);
  window.addEventListener("storage", onChange);
  return function unsubscribe() {
    listeners.delete(onChange);
    window.removeEventListener("storage", onChange);
  };
}

function toggleStation(stationId: string) {
  const stations = readStations();
  savedStations = stations.includes(stationId)
    ? stations.filter(function isOther(id) {
        return id !== stationId;
      })
    : [...stations, stationId];
  savedText = JSON.stringify(savedStations);
  try {
    window.localStorage.setItem(storageKey, savedText);
  } catch {
    savedText = null;
  }
  for (const notify of listeners) notify();
}

export function useSavedStations(): readonly [readonly string[], (stationId: string) => void] {
  return [useSyncExternalStore(subscribe, readStations, readServerStations), toggleStation];
}
