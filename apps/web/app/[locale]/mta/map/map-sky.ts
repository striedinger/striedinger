import type { MapColorScheme, MapLight } from "./map-style";
import type { SunPosition } from "./sun-position";
import type { CityWeather } from "./types";

import { smoothStep } from "./train-placement";

interface SkyVeil {
  readonly color: string;
  readonly opacity: number;
}

export interface MapSky {
  readonly scheme: MapColorScheme;
  readonly light: MapLight;
  readonly veils: readonly SkyVeil[];
  readonly fogOpacity: number;
}

const nightAltitude = -4;
const clearVisibilityMeters = 9_000;

const plainLight: MapLight = {
  anchor: "viewport",
  color: "#ffffff",
  intensity: 0.18,
  position: [1.3, 210, 35],
};

export function getPlainSky(scheme: MapColorScheme): MapSky {
  return { scheme, light: plainLight, veils: [], fogOpacity: 0 };
}

function isNight(sun: SunPosition): boolean {
  return sun.altitude < nightAltitude;
}

export function getMapSky(sun: SunPosition, weather: CityWeather | null): MapSky {
  const isDark = isNight(sun);
  const cloudCover = weather?.cloudCover ?? 0;
  const golden = smoothStep(-3, 1.5, sun.altitude) * (1 - smoothStep(3, 11, sun.altitude));
  const dusk =
    smoothStep(-12, nightAltitude, sun.altitude) * (1 - smoothStep(-2, 2.5, sun.altitude));
  const sunlight = 1 - cloudCover * 0.7;
  const fog = weather ? 1 - smoothStep(400, clearVisibilityMeters, weather.visibilityMeters) : 0;
  const isWet = Boolean(weather?.precipitation);
  return {
    scheme: isDark ? "dark" : "light",
    light: {
      anchor: "map",
      color: golden > 0.4 ? "#fff0e0" : isDark ? "#b9c8ee" : "#ffffff",
      intensity: isDark ? 0.14 : 0.16 + 0.16 * sunlight * smoothStep(0, 12, sun.altitude),
      position: [1.3, Math.round(sun.azimuth), Math.round(Math.min(75, 90 - sun.altitude))],
    },
    veils: [
      { color: "#ff9a3c", opacity: golden * sunlight * 0.14 },
      { color: isDark ? "#4a3f86" : "#5b4a9c", opacity: dusk * 0.26 },
      {
        color: isDark ? "#0b0f18" : "#6b7687",
        opacity: (cloudCover * 0.1 + (isWet ? 0.08 : 0)) * (isDark ? 0.6 : 1),
      },
    ].filter(function isVisible(veil: SkyVeil) {
      return veil.opacity > 0.01;
    }),
    fogOpacity: fog * (isDark ? 0.17 : 0.45),
  };
}
