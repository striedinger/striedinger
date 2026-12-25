import "server-only";
import { cacheLife, cacheTag } from "next/cache";

import type { CityWeather } from "../../app/[locale]/mta/map/types";

import { chooseWeather, parseObservation, type WeatherObservation } from "./weather-observation";

const stations = ["KNYC", "KLGA", "KJFK", "KEWR"] as const;

async function loadObservation(station: string): Promise<WeatherObservation | null> {
  try {
    const response = await fetch(
      `https://api.weather.gov/stations/${station}/observations/latest`,
      {
        headers: { Accept: "application/geo+json", "User-Agent": "Mozilla/5.0" },
        signal: AbortSignal.timeout(6_000),
        cache: "no-store",
      },
    );
    return response.ok ? parseObservation(await response.json(), Date.now()) : null;
  } catch {
    return null;
  }
}

export async function getCityWeather(): Promise<CityWeather> {
  "use cache";
  cacheLife({ stale: 120, revalidate: 300, expire: 3_600 });
  cacheTag("city-weather");

  const observations = await Promise.all(
    stations.map(function loadStation(station) {
      return loadObservation(station);
    }),
  );
  const weather = chooseWeather(observations, Date.now());
  if (!weather) throw new Error("No weather station has a recent observation");
  return weather;
}
