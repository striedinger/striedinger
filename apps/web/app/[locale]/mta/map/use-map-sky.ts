import { useSyncExternalStore } from "react";

import type { MapColorScheme } from "./map-style";
import type { CityWeather } from "./types";

import { getMapSky, getPlainSky, type MapSky } from "./map-sky";
import { getSunPosition } from "./sun-position";

const minuteMilliseconds = 60_000;
const sunsetAltitude = -0.83;

function subscribeToMinutes(onChange: () => void) {
  const intervalId = window.setInterval(onChange, 10_000);
  document.addEventListener("visibilitychange", onChange);
  return function unsubscribeFromMinutes() {
    window.clearInterval(intervalId);
    document.removeEventListener("visibilitychange", onChange);
  };
}

function readMinute(): number {
  return Math.floor(Date.now() / minuteMilliseconds);
}

function readServerMinute(): null {
  return null;
}

function getDarkQuery(): MediaQueryList {
  return window.matchMedia("(prefers-color-scheme: dark)");
}

function subscribeToScheme(onChange: () => void) {
  const query = getDarkQuery();
  query.addEventListener("change", onChange);
  return function unsubscribeFromScheme() {
    query.removeEventListener("change", onChange);
  };
}

function readScheme(): MapColorScheme {
  return getDarkQuery().matches ? "dark" : "light";
}

function readServerScheme(): MapColorScheme {
  return "light";
}

export function useMapSky(
  weather: CityWeather | null,
  isEnabled: boolean,
): { readonly sky: MapSky; readonly isDaytime: boolean | null } {
  const minute = useSyncExternalStore(subscribeToMinutes, readMinute, readServerMinute);
  const deviceScheme = useSyncExternalStore(subscribeToScheme, readScheme, readServerScheme);
  const sun = minute === null ? null : getSunPosition(minute * 60);
  return {
    sky: sun && isEnabled ? getMapSky(sun, weather) : getPlainSky(deviceScheme),
    isDaytime: sun && sun.altitude > sunsetAltitude,
  };
}
