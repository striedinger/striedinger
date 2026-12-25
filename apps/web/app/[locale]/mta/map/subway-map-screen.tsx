"use client";
import type * as React from "react";

import { Suspense, useState } from "react";

import type { LiveTrainSnapshot, MapSelection, MapStation, SubwayMapLabels } from "./types";

import { smallestBusZoom } from "./bus-placement";
import { LiveMapContent } from "./live-map-content";
import { MapOverlay } from "./map-overlay";
import { MapSearchBar } from "./map-search-bar";
import { RouteChips } from "./route-chips";
import { SkyOverlay } from "./sky-overlay";
import { searchablePlaces, stationById, subwayRoutes } from "./subway-map-data";
import { useCityWeather } from "./use-city-weather";
import { useLiveBuses } from "./use-live-buses";
import { useLiveFerries } from "./use-live-ferries";
import { useLiveRefresh } from "./use-live-refresh";
import { useMapSky } from "./use-map-sky";
import { setSourceData, useSubwayMap } from "./use-subway-map";
import { WeatherPill } from "./weather-pill";

interface SubwayMapScreenProps {
  readonly labels: SubwayMapLabels;
  readonly locale: string;
  readonly snapshotPromise: Promise<LiveTrainSnapshot | null>;
}

type LocationState = "idle" | "loading" | "active" | "error";

function getPanelPadding() {
  return window.matchMedia("(min-width: 40rem)").matches
    ? { top: 0, right: 0, bottom: 0, left: 408 }
    : { top: 120, right: 0, bottom: Math.round(window.innerHeight * 0.46), left: 0 };
}

export function SubwayMapScreen({
  labels,
  locale,
  snapshotPromise,
}: Readonly<SubwayMapScreenProps>): React.JSX.Element {
  const [container, setContainer] = useState<HTMLElement | null>(null);
  const [selection, setSelection] = useState<MapSelection | null>(null);
  const [selectedRoute, setSelectedRoute] = useState<string | null>(null);
  const [locationState, setLocationState] = useState<LocationState>("idle");
  const isRefreshing = useLiveRefresh();
  const [areFerriesShown, setAreFerriesShown] = useState(true);
  const ferryState = useLiveFerries(areFerriesShown);
  const [isSkyShown, setIsSkyShown] = useState(true);
  const weather = useCityWeather();
  const { sky, isDaytime } = useMapSky(weather, isSkyShown);
  const map = useSubwayMap(container, selectedRoute, ferryState.routes, sky, setSelection);
  const [areBusesShown, setAreBusesShown] = useState(false);
  const busState = useLiveBuses(map, areBusesShown);
  const selectedStation = selection?.kind === "station" ? stationById.get(selection.id) : undefined;
  const selectedName = selectedStation?.name ?? null;

  function focusCoordinate(coordinate: readonly [number, number]) {
    map?.easeTo({
      center: [coordinate[0], coordinate[1]],
      zoom: Math.max(map.getZoom(), 14.5),
      padding: getPanelPadding(),
      duration: 700,
    });
  }

  function focusStation(stationId: string) {
    const station = stationById.get(stationId);
    if (!station) return;
    setSelection({ kind: "station", id: station.id });
    focusCoordinate([station.longitude, station.latitude]);
  }

  function selectSearchedStation(station: MapStation) {
    focusStation(station.id);
  }

  function locateUser() {
    if (!("geolocation" in navigator)) {
      setLocationState("error");
      return;
    }
    setLocationState("loading");
    navigator.geolocation.getCurrentPosition(
      function showPosition(position) {
        setLocationState("active");
        if (!map) return;
        const coordinates: [number, number] = [position.coords.longitude, position.coords.latitude];
        setSourceData(map, "user-location", {
          type: "Feature",
          geometry: { type: "Point", coordinates },
          properties: { accuracy: position.coords.accuracy },
        });
        map.easeTo({ center: coordinates, zoom: Math.max(map.getZoom(), 15), duration: 800 });
      },
      function showLocationError() {
        setLocationState("error");
      },
      { enableHighAccuracy: true, timeout: 10_000, maximumAge: 30_000 },
    );
  }

  function toggleBuses() {
    setAreBusesShown(!areBusesShown);
    if (areBusesShown) {
      if (selection?.kind === "bus") setSelection(null);
      return;
    }
    if (map && map.getZoom() < smallestBusZoom)
      map.easeTo({ zoom: smallestBusZoom + 0.4, duration: 900 });
  }

  function toggleFerries() {
    setAreFerriesShown(!areFerriesShown);
    if (areFerriesShown && selection?.kind === "ferry") setSelection(null);
  }

  function setTrainSelection(trainId: string) {
    setSelection({ kind: "train", id: trainId });
  }

  const overlayProps = {
    labels,
    locale,
    map,
    selection,
    selectedRoute,
    busState,
    ferryState,
    isRefreshing,
    isDark: sky.scheme === "dark",
    locationState,
    onLocate: locateUser,
    onToggleBuses: toggleBuses,
    onToggleFerries: toggleFerries,
    onSelect: setSelection,
    onFocusStation: focusStation,
  };

  return (
    <div className="relative flex-1 overflow-hidden bg-ios-secondary-background">
      <section
        ref={setContainer}
        aria-label={labels.title}
        className="absolute inset-0 [&_canvas]:absolute [&_canvas]:top-0 [&_canvas]:left-0 [&_canvas]:touch-none [&_canvas]:outline-none"
      />
      <SkyOverlay
        sky={sky}
        precipitation={isSkyShown ? (weather?.precipitation ?? null) : null}
        eastwardWind={weather?.eastwardWind ?? 0}
      />
      <div className="pointer-events-none absolute inset-x-0 top-0 z-20 flex flex-col gap-1 px-3 pt-safe-plus-3 sm:flex-row sm:items-start sm:gap-3 sm:px-4">
        <MapSearchBar
          labels={labels}
          stations={searchablePlaces}
          selectedName={selectedName}
          onSelectStation={selectSearchedStation}
          onClear={function clearSelection() {
            setSelection(null);
          }}
        />
        <div className="flex min-w-0 flex-col gap-1 sm:flex-1 sm:px-1">
          <RouteChips
            labels={labels}
            routes={subwayRoutes}
            selectedRoute={selectedRoute}
            onSelectRoute={setSelectedRoute}
          />
          {isDaytime === null ? null : (
            <WeatherPill
              labels={labels}
              locale={locale}
              weather={weather}
              isDaytime={isDaytime}
              isShown={isSkyShown}
              onToggle={function toggleSky() {
                setIsSkyShown(!isSkyShown);
              }}
            />
          )}
        </div>
      </div>
      <Suspense
        fallback={
          <MapOverlay {...overlayProps} snapshot={undefined} onSelectTrain={setTrainSelection} />
        }
      >
        <LiveMapContent
          {...overlayProps}
          snapshotPromise={snapshotPromise}
          onFocusCoordinate={focusCoordinate}
        />
      </Suspense>
    </div>
  );
}
