import { useState } from "react";

import type { LiveTrainSnapshot, UserLocation } from "./types";

import { getComplexStationIds, stationById } from "./subway-map-data";
import {
  getStationWalks,
  getWalksFromCoordinate,
  getWalkSeconds,
  parseTrip,
  type Coordinate,
  type StationWalk,
  type TripEnds,
  type TripPlace,
} from "./trip-place";
import { planTrips, type Trip } from "./trip-planner";

export interface TripPlan {
  readonly ends: TripEnds;
  readonly needsLocation: boolean;
  readonly isReady: boolean;
  readonly trips: readonly Trip[];
  readonly chosenTrip: Trip | null;
  readonly chosenKey: string | null;
  readonly choose: (key: string) => void;
}

interface ResolvedPlace {
  readonly coordinate: Coordinate;
  readonly walks: readonly StationWalk[];
}

interface TripChoice {
  readonly tripId: string;
  readonly key: string;
}

function resolvePlace(
  place: TripPlace | null,
  userCoordinate: Coordinate | null,
): ResolvedPlace | null {
  if (!place) return null;
  if (place.kind === "station") {
    const station = stationById.get(place.id);
    return station
      ? {
          coordinate: [station.longitude, station.latitude],
          walks: getStationWalks(station.id),
        }
      : null;
  }
  const coordinate: Coordinate | null =
    place.kind === "me" ? userCoordinate : [place.longitude, place.latitude];
  return coordinate ? { coordinate, walks: getWalksFromCoordinate(coordinate) } : null;
}

function findTrips(
  ends: TripEnds,
  snapshot: LiveTrainSnapshot | null,
  userCoordinate: Coordinate | null,
): Trip[] {
  const from = resolvePlace(ends.from, userCoordinate);
  const to = resolvePlace(ends.to, userCoordinate);
  if (!from || !to || !snapshot) return [];
  return planTrips({
    trains: [...snapshot.trains, ...snapshot.waitingTrains],
    origins: from.walks,
    destinations: to.walks,
    walkSeconds: getWalkSeconds(from.coordinate, to.coordinate),
    nowSeconds: snapshot.updatedAt,
    getTransfers: getComplexStationIds,
  });
}

function roundCoordinate(value: number): number {
  return Math.round(value * 2_000) / 2_000;
}

export function useTripPlan(
  tripId: string | null,
  snapshot: LiveTrainSnapshot | null,
  userLocation: UserLocation | null,
): TripPlan {
  const [choice, setChoice] = useState<TripChoice | null>(null);
  const [plan, setPlan] = useState<{
    readonly key: string;
    readonly snapshot: LiveTrainSnapshot | null;
    readonly trips: readonly Trip[];
  }>({ key: "", snapshot: null, trips: [] });
  const ends = parseTrip(tripId ?? "");
  const usesLocation = ends.from?.kind === "me" || ends.to?.kind === "me";
  const longitude = userLocation ? roundCoordinate(userLocation.longitude) : null;
  const latitude = userLocation ? roundCoordinate(userLocation.latitude) : null;
  const key =
    tripId === null ? "" : `${tripId}|${usesLocation ? `${longitude},${latitude}` : "fixed"}`;
  if (key !== plan.key || (tripId !== null && snapshot !== plan.snapshot))
    setPlan({
      key,
      snapshot,
      trips:
        tripId === null
          ? []
          : findTrips(
              ends,
              snapshot,
              longitude === null || latitude === null ? null : [longitude, latitude],
            ),
    });

  const chosenKey = choice?.tripId === tripId ? choice.key : null;
  const chosenTrip =
    plan.trips.find(function isChosen(trip) {
      return trip.key === chosenKey;
    }) ??
    plan.trips[0] ??
    null;
  const needsLocation = usesLocation && !userLocation;

  function choose(nextKey: string) {
    if (tripId !== null) setChoice({ tripId, key: nextKey });
  }

  return {
    ends,
    needsLocation,
    isReady: ends.from !== null && ends.to !== null && !needsLocation && snapshot !== null,
    trips: plan.trips,
    chosenTrip,
    chosenKey,
    choose,
  };
}
