import type { MapStation } from "./types";

import { getComplexStationIds, stationById } from "./subway-map-data";

const maximumSuggestions = 8;
const maximumNearbyStations = 5;
const fullWords = new Map([
  ["av", "avenue"],
  ["avs", "avenues"],
  ["blvd", "boulevard"],
  ["ctr", "center"],
  ["ft", "fort"],
  ["hts", "heights"],
  ["hwy", "highway"],
  ["ln", "lane"],
  ["mt", "mount"],
  ["pk", "park"],
  ["pkwy", "parkway"],
  ["pl", "place"],
  ["rd", "road"],
  ["sq", "square"],
  ["st", "street"],
  ["sts", "streets"],
  ["tpke", "turnpike"],
  ["wtc", "world trade center"],
]);

function readWords(value: string): string[] {
  return value
    .toLowerCase()
    .normalize("NFD")
    .replaceAll(/[\u0300-\u036F'’.]/gu, "")
    .replaceAll(/(\d)(?:st|nd|rd|th)\b/gu, "$1")
    .split(/[^a-z0-9]+/u)
    .filter(Boolean);
}

function spellOut(words: readonly string[]): string {
  return words
    .map(function readFullWord(word) {
      return fullWords.get(word) ?? word;
    })
    .join(" ");
}

function rankName(name: string, queryWords: readonly string[]): number | null {
  const nameWords = readWords(name);
  const searchableWords = [...nameWords, ...spellOut(nameWords).split(" ")];
  const matchesEveryWord = queryWords.every(function isInName(queryWord) {
    return searchableWords.some(function startsWithQuery(word) {
      return word.startsWith(queryWord);
    });
  });
  const shortName = nameWords.join(" ");
  const shortQuery = queryWords.join(" ");
  if (shortName.startsWith(shortQuery) || spellOut(nameWords).startsWith(spellOut(queryWords)))
    return 0;
  if (matchesEveryWord) return 1;
  return shortName.includes(shortQuery) ? 2 : null;
}

function rankStation(station: MapStation, queryWords: readonly string[]): number | null {
  const ranks = getComplexStationIds(station.id).flatMap(function rankMember(memberId) {
    const rank = rankName(stationById.get(memberId)?.name ?? "", queryWords);
    return rank === null ? [] : [rank];
  });
  return ranks.length === 0 ? null : Math.min(...ranks);
}

interface RankedStation {
  readonly station: MapStation;
  readonly rank: number;
}

export function findStations(stations: readonly MapStation[], query: string): MapStation[] {
  const queryWords = readWords(query);
  if (queryWords.length === 0) return [];
  const seenNames = new Set<string>();
  return stations
    .flatMap(function rankMatch(station): RankedStation[] {
      const rank = rankStation(station, queryWords);
      return rank === null ? [] : [{ station, rank }];
    })
    .toSorted(function byRank<RankedType extends RankedStation>(
      first: Readonly<RankedType>,
      second: Readonly<RankedType>,
    ) {
      return first.rank - second.rank;
    })
    .flatMap(function keepFirstWithRoutes<RankedType extends RankedStation>({
      station,
    }: Readonly<RankedType>) {
      const key = `${station.name}|${station.routes.join("")}`;
      if (seenNames.has(key)) return [];
      seenNames.add(key);
      return [station];
    })
    .slice(0, maximumSuggestions);
}

export function findNearbyStations(
  stations: readonly MapStation[],
  [longitude, latitude]: readonly [number, number],
  maximumStations = maximumNearbyStations,
): MapStation[] {
  const longitudeScale = Math.cos((latitude * Math.PI) / 180);
  function measure(station: MapStation) {
    return Math.hypot(
      (station.longitude - longitude) * longitudeScale,
      station.latitude - latitude,
    );
  }
  return stations
    .toSorted(function byDistance(first, second) {
      return measure(first) - measure(second);
    })
    .slice(0, maximumStations);
}
