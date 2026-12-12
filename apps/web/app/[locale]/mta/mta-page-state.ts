import type { InitialMtaState } from "./types";

import { singleSearchParam } from "../../../lib/search-params";
import { hasText } from "../../../lib/values";
import { defaultLocation } from "./mta-data";

export function getInitialState(
  searchParams: Readonly<Record<string, string | readonly string[] | undefined>>,
): {
  readonly initialState: InitialMtaState;
  readonly locationQuery: string;
} {
  const latitude = Number(singleSearchParam(searchParams["latitude"]));
  const longitude = Number(singleSearchParam(searchParams["longitude"]));
  const hasValidCoordinates =
    Number.isFinite(latitude) &&
    latitude >= -90 &&
    latitude <= 90 &&
    Number.isFinite(longitude) &&
    longitude >= -180 &&
    longitude <= 180;
  const requestedLocationName = singleSearchParam(searchParams["location"])?.trim().slice(0, 160);
  const locationName =
    requestedLocationName === undefined || requestedLocationName === ""
      ? "Lower Manhattan"
      : requestedLocationName;
  const requestedRoute = singleSearchParam(searchParams["train"])?.trim().toUpperCase();
  return {
    initialState: {
      coordinates: hasValidCoordinates ? { latitude, longitude } : defaultLocation,
      locationName,
      selectedRoute:
        hasText(requestedRoute) && /^[1-7ACEBDFMGJZLNQRWS]$/u.test(requestedRoute)
          ? requestedRoute
          : null,
    },
    locationQuery:
      singleSearchParam(searchParams["q"])?.trim().replaceAll(/\s+/gu, " ").slice(0, 160) ?? "",
  };
}
