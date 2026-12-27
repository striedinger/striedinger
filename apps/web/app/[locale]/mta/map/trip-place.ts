import { hasText } from "../../../../lib/values";
import { findNearbyStations } from "./station-search";
import { getComplexStationIds, searchablePlaces, stationById } from "./subway-map-data";

export type TripPlace =
  | { readonly kind: "me" }
  | { readonly kind: "station"; readonly id: string }
  | {
      readonly kind: "address";
      readonly label: string;
      readonly longitude: number;
      readonly latitude: number;
    };

export interface TripEnds {
  readonly from: TripPlace | null;
  readonly to: TripPlace | null;
}

export interface StationWalk {
  readonly stationId: string;
  readonly seconds: number;
}

export type Coordinate = readonly [longitude: number, latitude: number];

const walkingMetersPerSecond = 1.3;
const streetDetour = 1.3;
const farthestWalkSeconds = 1_500;
const maximumStations = 12;

function serializePlace(place: TripPlace | null): string {
  if (!place) return "";
  if (place.kind === "me") return "me";
  if (place.kind === "station") return place.id;
  return `${place.latitude.toFixed(5)},${place.longitude.toFixed(5)},${place.label.replaceAll("~", " ")}`;
}

function parsePlace(text: string): TripPlace | null {
  if (text === "me") return { kind: "me" };
  if (stationById.has(text)) return { kind: "station", id: text };
  const match = /^(-?\d+\.\d+),(-?\d+\.\d+),(.+)$/u.exec(text);
  return match && hasText(match[3])
    ? {
        kind: "address",
        label: match[3],
        latitude: Number(match[1]),
        longitude: Number(match[2]),
      }
    : null;
}

export function serializeTrip({ from, to }: TripEnds): string {
  return `${serializePlace(from)}~${serializePlace(to)}`;
}

export function parseTrip(text: string): TripEnds {
  const [from = "", to = ""] = text.split("~");
  return { from: parsePlace(from), to: parsePlace(to) };
}

export function getWalkSeconds(from: Coordinate, to: Coordinate): number {
  const longitudeMeters = 111_320 * Math.cos((from[1] * Math.PI) / 180);
  const meters = Math.hypot((to[0] - from[0]) * longitudeMeters, (to[1] - from[1]) * 111_320);
  return Math.round((meters * streetDetour) / walkingMetersPerSecond);
}

export function getWalksFromCoordinate(origin: Coordinate): StationWalk[] {
  const walks = findNearbyStations(searchablePlaces, origin, maximumStations).flatMap(
    function toWalks(place) {
      return getComplexStationIds(place.id).flatMap(function toWalk(stationId) {
        const station = stationById.get(stationId);
        return station
          ? [
              {
                stationId,
                seconds: getWalkSeconds(origin, [station.longitude, station.latitude]),
              },
            ]
          : [];
      });
    },
  );
  const nearest = Math.min(
    ...walks.map(function readSeconds({ seconds }: StationWalk) {
      return seconds;
    }),
  );
  return walks.filter(function isWalkable({ seconds }: StationWalk) {
    return seconds <= Math.max(farthestWalkSeconds, nearest);
  });
}

export function getStationWalks(stationId: string): StationWalk[] {
  return getComplexStationIds(stationId).map(function toWalk(memberId) {
    return { stationId: memberId, seconds: 0 };
  });
}
