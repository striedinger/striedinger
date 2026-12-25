import type { CityWeather, Precipitation, WeatherKind } from "../../app/[locale]/mta/map/types";

import { hasText, isRecord } from "../values";

export interface WeatherObservation {
  readonly time: number;
  readonly weather: CityWeather;
}

const recentObservationMilliseconds = 2_700_000;
const oldestObservationMilliseconds = 7_200_000;
const cloudShares: Readonly<Record<string, number>> = {
  CLR: 0,
  SKC: 0,
  FEW: 0.2,
  SCT: 0.4,
  BKN: 0.75,
  OVC: 1,
  VV: 1,
};

function readMeasurement(properties: Readonly<Record<string, unknown>>, name: string) {
  const measurement = properties[name];
  const value = isRecord(measurement) ? measurement["value"] : null;
  return typeof value === "number" ? value : null;
}

function readList(value: unknown): ReadonlyArray<Readonly<Record<string, unknown>>> {
  return Array.isArray(value)
    ? value.filter(function isRecordItem(item: unknown): item is Record<string, unknown> {
        return isRecord(item);
      })
    : [];
}

function readPrecipitation(
  reports: ReadonlyArray<Readonly<Record<string, unknown>>>,
): Precipitation | null {
  let strongest: Precipitation | null = null;
  for (const report of reports) {
    const name = typeof report["weather"] === "string" ? report["weather"] : "";
    const isSnow = /snow|ice|sleet|hail/u.test(name);
    if (!isSnow && !/rain|drizzle|thunder/u.test(name)) continue;
    const intensity = { light: 0.35, heavy: 1 }[String(report["intensity"])] ?? 0.65;
    if (!strongest || intensity > strongest.intensity)
      strongest = { kind: isSnow ? "snow" : "rain", intensity };
  }
  return strongest;
}

function chooseKind(
  names: string,
  precipitation: Precipitation | null,
  cloudCover: number,
): WeatherKind {
  if (names.includes("thunder")) return "thunderstorm";
  if (precipitation?.kind === "snow") return "snow";
  if (precipitation) {
    if (precipitation.intensity < 0.5) return "lightRain";
    return precipitation.intensity > 0.9 ? "heavyRain" : "rain";
  }
  if (names.includes("fog") || names.includes("haze")) return "fog";
  if (cloudCover > 0.6) return "cloudy";
  return cloudCover > 0.1 ? "partlyCloudy" : "clear";
}

export function parseObservation(observation: unknown, now: number): WeatherObservation | null {
  const properties = isRecord(observation) ? observation["properties"] : null;
  if (!isRecord(properties)) return null;
  const temperature = readMeasurement(properties, "temperature");
  const timestamp = Date.parse(String(properties["timestamp"]));
  const description = properties["textDescription"];
  const cloudLayers = readList(properties["cloudLayers"]);
  const isComplete =
    cloudLayers.length > 0 || (typeof description === "string" && hasText(description));
  if (temperature === null || !isComplete || !(now - timestamp < oldestObservationMilliseconds))
    return null;
  const reports = readList(properties["presentWeather"]).filter(function isOverhead(report) {
    return report["inVicinity"] !== true;
  });
  const names = reports
    .flatMap(function readName(report) {
      return hasText(String(report["weather"])) ? [String(report["weather"])] : [];
    })
    .join(" ");
  const cloudCover = cloudLayers.reduce(function findCover(highest, layer) {
    return Math.max(highest, cloudShares[String(layer["amount"])] ?? 0);
  }, 0);
  const precipitation = readPrecipitation(reports);
  const windRadians = ((readMeasurement(properties, "windDirection") ?? 0) * Math.PI) / 180;
  const windSpeed = readMeasurement(properties, "windSpeed") ?? 0;
  return {
    time: timestamp,
    weather: {
      kind: chooseKind(names, precipitation, cloudCover),
      celsius: temperature,
      cloudCover,
      visibilityMeters: readMeasurement(properties, "visibility") ?? 16_000,
      eastwardWind: Math.round((-Math.sin(windRadians) * windSpeed * 10) / 3.6) / 10,
      precipitation,
    },
  };
}

export function chooseWeather(
  observations: ReadonlyArray<WeatherObservation | null>,
  now: number,
): CityWeather | null {
  let newest: WeatherObservation | null = null;
  for (const observation of observations) {
    if (!observation) continue;
    if (now - observation.time < recentObservationMilliseconds) return observation.weather;
    if (!newest || observation.time > newest.time) newest = observation;
  }
  return newest?.weather ?? null;
}
