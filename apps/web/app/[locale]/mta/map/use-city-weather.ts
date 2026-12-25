import { useEffect, useState } from "react";

import type { CityWeather } from "./types";

import { isRecord } from "../../../../lib/values";

const refreshMilliseconds = 300_000;
const retryMilliseconds = 30_000;

function isCityWeather(value: unknown): value is CityWeather {
  return (
    isRecord(value) && typeof value["kind"] === "string" && typeof value["celsius"] === "number"
  );
}

export function useCityWeather(): CityWeather | null {
  const [weather, setWeather] = useState<CityWeather | null>(null);

  useEffect(function followWeather() {
    const controller = new AbortController();
    let timeoutId: number | undefined;

    async function loadWeather(): Promise<CityWeather | null> {
      try {
        const response = await fetch("/city-weather.json", { signal: controller.signal });
        const result: unknown = response.ok ? await response.json() : null;
        return isCityWeather(result) ? result : null;
      } catch {
        return null;
      }
    }

    async function refresh() {
      window.clearTimeout(timeoutId);
      if (document.visibilityState !== "visible") return;
      const nextWeather = await loadWeather();
      if (controller.signal.aborted) return;
      if (nextWeather) setWeather(nextWeather);
      window.clearTimeout(timeoutId);
      timeoutId = window.setTimeout(
        startRefresh,
        nextWeather ? refreshMilliseconds : retryMilliseconds,
      );
    }

    function startRefresh() {
      void refresh();
    }

    startRefresh();
    document.addEventListener("visibilitychange", startRefresh);
    return function stopFollowing() {
      controller.abort();
      window.clearTimeout(timeoutId);
      document.removeEventListener("visibilitychange", startRefresh);
    };
  }, []);

  return weather;
}
