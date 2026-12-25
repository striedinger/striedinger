import { useEffect, useRef, useState } from "react";

import type { UserLocation } from "./types";

export type LocationState = "idle" | "loading" | "active" | "error";

export function useUserLocation(): {
  readonly location: UserLocation | null;
  readonly locationState: LocationState;
  readonly locate: (onFound: (location: UserLocation) => void) => void;
} {
  const [location, setLocation] = useState<UserLocation | null>(null);
  const [locationState, setLocationState] = useState<LocationState>("idle");
  const watchId = useRef<number | null>(null);

  function stopWatching() {
    if (watchId.current !== null) navigator.geolocation.clearWatch(watchId.current);
    watchId.current = null;
  }

  useEffect(function stopOnLeave() {
    return function stopWatchingOnLeave() {
      if (watchId.current !== null) navigator.geolocation.clearWatch(watchId.current);
    };
  }, []);

  function locate(onFound: (location: UserLocation) => void) {
    if (!("geolocation" in navigator)) {
      setLocationState("error");
      return;
    }
    if (location) {
      onFound(location);
      return;
    }
    stopWatching();
    setLocationState("loading");
    let isFirstFix = true;
    watchId.current = navigator.geolocation.watchPosition(
      function followPosition({ coords }) {
        const { longitude, latitude, accuracy } = coords;
        const nextLocation = { longitude, latitude, accuracy };
        setLocation(nextLocation);
        setLocationState("active");
        if (isFirstFix) onFound(nextLocation);
        isFirstFix = false;
      },
      function showLocationError() {
        if (!isFirstFix) return;
        stopWatching();
        setLocationState("error");
      },
      { enableHighAccuracy: true, timeout: 10_000, maximumAge: 10_000 },
    );
  }

  return { location, locationState, locate };
}
