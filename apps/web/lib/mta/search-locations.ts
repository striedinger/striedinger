import { cacheLife, cacheTag } from "next/cache";
import { z } from "zod";
import "server-only";

import { hasText } from "../values";

const geoResponse = z.object({
  features: z
    .array(
      z.object({
        geometry: z.object({ coordinates: z.tuple([z.number(), z.number()]) }).nullish(),
        properties: z.object({ label: z.string().nullish(), name: z.string().nullish() }).nullish(),
      }),
    )
    .optional(),
});
export interface LocationSuggestion {
  label: string;
  latitude: number;
  longitude: number;
}

export function searchLocations(
  text: string,
  mode: "autocomplete" | "search",
): Promise<LocationSuggestion[]> {
  const normalizedText = text.trim().replaceAll(/\s+/g, " ").slice(0, 160);
  if (normalizedText.length < 2) return Promise.resolve([]);
  return loadLocations({ mode, text: normalizedText });
}

async function loadLocations({
  mode,
  text: normalizedText,
}: {
  mode: "autocomplete" | "search";
  text: string;
}): Promise<LocationSuggestion[]> {
  "use cache";
  cacheLife({ stale: 86_400, revalidate: 86_400, expire: 604_800 });
  cacheTag("mta-location-search", `mta-location:${mode}:${normalizedText.toLowerCase()}`);

  const endpoint = new URL(`https://geosearch.planninglabs.nyc/v2/${mode}`);
  endpoint.searchParams.set("text", normalizedText);
  endpoint.searchParams.set("size", mode === "search" ? "1" : "6");
  endpoint.searchParams.set("boundary.country", "USA");
  const response = await fetch(endpoint, {
    headers: { Accept: "application/json" },
    signal: AbortSignal.timeout(5_000),
    next: { revalidate: 86_400 },
  });
  if (!response.ok) throw new Error("Location search failed");

  const result = geoResponse.parse(await response.json());
  return (result.features ?? []).flatMap(function normalizeFeature(feature) {
    const coordinates = feature.geometry?.coordinates;
    const label = feature.properties?.label ?? feature.properties?.name;
    if (
      !coordinates ||
      !hasText(label) ||
      !Number.isFinite(coordinates[0]) ||
      !Number.isFinite(coordinates[1])
    )
      return [];
    return [{ label, longitude: coordinates[0], latitude: coordinates[1] }];
  });
}
