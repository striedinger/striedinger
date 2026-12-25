import { describe, expect, it } from "vitest";

import { chooseWeather, parseObservation } from "../../../../lib/mta/weather-observation";
import { getMapSky } from "./map-sky";
import { getSunPosition } from "./sun-position";

function readSun(time: string) {
  return getSunPosition(Date.parse(time) / 1_000);
}

describe("map sky", () => {
  it("follows the New York sun through a winter and a summer day", () => {
    expect(readSun("2026-12-25T12:18:00Z").altitude).toBeCloseTo(-0.8, 0);
    expect(readSun("2026-12-25T21:33:00Z").altitude).toBeCloseTo(-0.8, 0);
    const noon = readSun("2026-06-21T16:58:00Z");
    expect(noon.altitude).toBeCloseTo(72.7, 0);
    expect(noon.azimuth).toBeCloseTo(180, -1);
  });

  it("is light by day, warm at sunset and dark at night", () => {
    const day = getMapSky(readSun("2026-12-25T17:00:00Z"), null);
    const sunset = getMapSky(readSun("2026-12-25T21:15:00Z"), null);
    const night = getMapSky(readSun("2026-12-26T02:00:00Z"), null);
    expect([day.scheme, sunset.scheme, night.scheme]).toEqual(["light", "light", "dark"]);
    expect(day.veils).toHaveLength(0);
    expect(sunset.veils[0]?.color).toBe("#ff9a3c");
    expect(night.veils).toHaveLength(0);
  });

  it("thickens fog as visibility drops", () => {
    const sun = readSun("2026-12-25T17:00:00Z");
    const weather = {
      kind: "fog",
      celsius: 8,
      cloudCover: 1,
      eastwardWind: 0,
      precipitation: null,
    } as const;
    const mist = getMapSky(sun, { ...weather, visibilityMeters: 6_000 }).fogOpacity;
    const dense = getMapSky(sun, { ...weather, visibilityMeters: 400 }).fogOpacity;
    expect(getMapSky(sun, { ...weather, visibilityMeters: 16_000 }).fogOpacity).toBe(0);
    expect(mist).toBeGreaterThan(0);
    expect(dense).toBeGreaterThan(mist * 2);
  });
});

describe("weather observations", () => {
  const now = Date.parse("2026-12-25T01:20:00Z");

  function report(timestamp: string, details: Readonly<Record<string, unknown>>) {
    return parseObservation(
      { properties: { timestamp, temperature: { value: 16.7 }, ...details } },
      now,
    );
  }

  it("skips a station that leaves out the sky instead of calling it clear", () => {
    const blank = report("2026-12-25T01:15:00Z", {
      textDescription: "",
      cloudLayers: [],
      presentWeather: [],
    });
    const rainy = report("2026-12-25T01:05:00Z", {
      textDescription: "Light Rain",
      cloudLayers: [{ amount: "OVC" }],
      presentWeather: [{ intensity: "light", weather: "rain" }],
    });
    expect(blank).toBeNull();
    expect(chooseWeather([blank, rainy], now)?.kind).toBe("lightRain");
  });

  it("prefers a recent report over an older one from a closer station", () => {
    const old = report("2026-12-25T00:15:00Z", { textDescription: "Clear", cloudLayers: [] });
    const recent = report("2026-12-25T01:05:00Z", {
      textDescription: "Snow",
      cloudLayers: [{ amount: "OVC" }],
      presentWeather: [{ intensity: null, weather: "snow" }],
    });
    expect(chooseWeather([old, recent], now)?.precipitation?.kind).toBe("snow");
    expect(chooseWeather([old, null], now)?.kind).toBe("clear");
  });

  it("does not rain on the city when a storm is only nearby", () => {
    const nearby = report("2026-12-25T01:15:00Z", {
      cloudLayers: [{ amount: "SCT" }],
      presentWeather: [{ intensity: null, weather: "thunderstorms", inVicinity: true }],
    });
    expect(nearby?.weather).toMatchObject({ kind: "partlyCloudy", precipitation: null });
  });
});
