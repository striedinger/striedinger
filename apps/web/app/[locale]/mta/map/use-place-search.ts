import { useEffect, useState } from "react";

import type { TripPlace } from "./trip-place";

import { isRecord } from "../../../../lib/values";

type Address = Extract<TripPlace, { readonly kind: "address" }>;

interface FoundAddresses {
  readonly query: string;
  readonly addresses: readonly Address[];
}

const settleMilliseconds = 250;
const shortestQuery = 3;
const noAddresses: readonly Address[] = [];

function readAddresses(value: unknown): Address[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap(function toAddress(item: unknown): Address[] {
    if (!isRecord(item)) return [];
    const { label, longitude, latitude } = item;
    return typeof label === "string" &&
      typeof longitude === "number" &&
      typeof latitude === "number"
      ? [{ kind: "address", label, longitude, latitude }]
      : [];
  });
}

export function usePlaceSearch(query: string): readonly Address[] {
  const [found, setFound] = useState<FoundAddresses | null>(null);
  const trimmedQuery = query.trim();

  useEffect(
    function searchPlaces(): (() => void) | undefined {
      if (trimmedQuery.length < shortestQuery) return undefined;
      const controller = new AbortController();

      async function search() {
        try {
          const response = await fetch(
            `/place-search.json?${new URLSearchParams({ query: trimmedQuery })}`,
            { signal: controller.signal },
          );
          if (!response.ok) return;
          setFound({ query: trimmedQuery, addresses: readAddresses(await response.json()) });
        } catch {
          if (!controller.signal.aborted) setFound(null);
        }
      }

      const timeoutId = window.setTimeout(function startSearch() {
        void search();
      }, settleMilliseconds);
      return function cancelSearch() {
        window.clearTimeout(timeoutId);
        controller.abort();
      };
    },
    [trimmedQuery],
  );

  return found && trimmedQuery.length >= shortestQuery ? found.addresses : noAddresses;
}
