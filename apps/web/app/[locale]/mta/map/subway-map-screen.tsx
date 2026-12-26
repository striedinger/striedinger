"use client";
import type * as React from "react";

import { cn } from "@workspace/ui/lib/utils";
import { Suspense, useEffect, useEffectEvent, useState } from "react";

import type { MapSelection, MapStation, SubwayMapLabels } from "./types";

import { triggerHapticFeedback } from "../../../../lib/haptics";
import { decodePolyline } from "../../../../lib/mta/polyline";
import { smallestBusZoom } from "./bus-placement";
import { LiveMapContent } from "./live-map-content";
import { MapCompass } from "./map-compass";
import { MapOverlay } from "./map-overlay";
import { MapSearchBar } from "./map-search-bar";
import { getMapTheme } from "./map-theme";
import { RouteChips } from "./route-chips";
import { SkyOverlay } from "./sky-overlay";
import { findNearbyStations } from "./station-search";
import { getRouteBounds, searchablePlaces, stationById, subwayRoutes } from "./subway-map-data";
import { useAdaptiveResolution } from "./use-adaptive-resolution";
import { useCityWeather } from "./use-city-weather";
import { useLinkedBus } from "./use-linked-bus";
import { useLiveBuses } from "./use-live-buses";
import { useLiveFerries } from "./use-live-ferries";
import { useLiveTrains } from "./use-live-trains";
import { useMapSelection } from "./use-map-selection";
import { useMapSky } from "./use-map-sky";
import { useSubwayMap } from "./use-subway-map";
import { useUserLocation } from "./use-user-location";
import { useVehicleFollow } from "./use-vehicle-follow";
import { WeatherPill } from "./weather-pill";

interface SubwayMapScreenProps {
  readonly labels: SubwayMapLabels;
  readonly locale: string;
  readonly snapshotTextPromise: Promise<string | null>;
}

const linkedVehicleZoom = 14.5;
const linkedBusZoom = 16;

function getPanelOffset(): [number, number] {
  return window.matchMedia("(min-width: 40rem)").matches
    ? [204, 0]
    : [0, Math.round(60 - window.innerHeight * 0.23)];
}

export function SubwayMapScreen({
  labels,
  locale,
  snapshotTextPromise,
}: Readonly<SubwayMapScreenProps>): React.JSX.Element {
  const [container, setContainer] = useState<HTMLElement | null>(null);
  const [selection, setSelection] = useMapSelection();
  const [isFollowing, setIsFollowing] = useState(true);
  const [selectedRoute, setSelectedRoute] = useState<string | null>(null);
  const { location: userLocation, locationState, locate } = useUserLocation();
  const { latestSnapshot, isRefreshing, isStale } = useLiveTrains();
  const [areFerriesShown, setAreFerriesShown] = useState(true);
  const ferryState = useLiveFerries(areFerriesShown);
  const [isSkyShown, setIsSkyShown] = useState(true);
  const weather = useCityWeather();
  const { sky, isDaytime } = useMapSky(weather, isSkyShown);

  function select(nextSelection: MapSelection | null) {
    if (nextSelection) triggerHapticFeedback();
    setIsFollowing(true);
    setSelection(nextSelection);
  }

  const map = useSubwayMap(container, selectedRoute, ferryState.routes, userLocation, sky, select);
  const [areBusesShown, setAreBusesShown] = useState(false);
  const busState = useLiveBuses(map, areBusesShown);
  const linkedBus = useLinkedBus(
    selection?.kind === "bus" ? selection.id : null,
    busState.buses,
    map !== null,
    function showLinkedBus(bus) {
      const position = decodePolyline(bus.path).at(-1);
      if (!position) return;
      map?.jumpTo({ center: [position[0], position[1]], zoom: linkedBusZoom });
      setAreBusesShown(true);
    },
  );
  useAdaptiveResolution(map);
  useVehicleFollow(map, selection, isFollowing, getPanelOffset, function stopFollowing() {
    setIsFollowing(false);
  });
  const selectedStation = selection?.kind === "station" ? stationById.get(selection.id) : undefined;
  const selectedName = selectedStation?.name ?? null;

  const closeWithEscape = useEffectEvent(function closeWithEscape<EventType extends KeyboardEvent>(
    event: Readonly<EventType>,
  ) {
    if (event.key === "Escape" && !event.defaultPrevented && selection) select(null);
  });
  const showLinkedPlace = useEffectEvent(function showLinkedPlace() {
    if (selectedStation) focusCoordinate([selectedStation.longitude, selectedStation.latitude]);
    else if (selection && selection.kind !== "bus") map?.jumpTo({ zoom: linkedVehicleZoom });
  });

  useEffect(function listenForEscape() {
    function handleKeyDown<EventType extends KeyboardEvent>(event: Readonly<EventType>) {
      closeWithEscape(event);
    }
    window.addEventListener("keydown", handleKeyDown);
    return function stopListening() {
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, []);

  useEffect(
    function openLinkedPlace() {
      if (map) showLinkedPlace();
    },
    [map],
  );

  function focusCoordinate(coordinate: readonly [number, number]) {
    map?.easeTo({
      center: [coordinate[0], coordinate[1]],
      zoom: Math.max(map.getZoom(), 14.5),
      offset: getPanelOffset(),
      duration: 700,
    });
  }

  function focusStation(stationId: string) {
    const station = stationById.get(stationId);
    if (!station) return;
    select({ kind: "station", id: station.id });
    focusCoordinate([station.longitude, station.latitude]);
  }

  function selectSearchedStation(station: MapStation) {
    focusStation(station.id);
  }

  function locateUser() {
    locate(function showLocation({ longitude, latitude }) {
      setIsFollowing(false);
      map?.easeTo({
        center: [longitude, latitude],
        zoom: Math.max(map.getZoom(), 15),
        offset: selection === null ? [0, 0] : getPanelOffset(),
        duration: 800,
      });
    });
  }

  function selectRoute(route: string | null) {
    triggerHapticFeedback();
    setSelectedRoute(route);
    const bounds = route === null ? null : getRouteBounds(route);
    if (!map || !bounds) return;
    setIsFollowing(false);
    const hasSidePanel = selection !== null && window.matchMedia("(min-width: 40rem)").matches;
    map.fitBounds(bounds, {
      padding: { top: 150, right: 72, bottom: 110, left: hasSidePanel ? 440 : 32 },
      bearing: map.getBearing(),
      pitch: map.getPitch(),
      duration: 900,
    });
  }

  function readNearbyStations() {
    const center = map?.getCenter();
    const origin: readonly [number, number] | null = userLocation
      ? [userLocation.longitude, userLocation.latitude]
      : center
        ? [center.lng, center.lat]
        : null;
    return origin ? findNearbyStations(searchablePlaces, origin) : [];
  }

  function toggleBuses() {
    setAreBusesShown(!areBusesShown);
    if (areBusesShown) {
      if (selection?.kind === "bus") select(null);
      return;
    }
    if (map && map.getZoom() < smallestBusZoom)
      map.easeTo({ zoom: smallestBusZoom + 0.4, duration: 900 });
  }

  function toggleFerries() {
    setAreFerriesShown(!areFerriesShown);
    if (areFerriesShown && selection?.kind === "ferry") select(null);
  }

  function setTrainSelection(trainId: string) {
    select({ kind: "train", id: trainId });
  }

  const overlayProps = {
    labels,
    locale,
    map,
    selection,
    selectedRoute,
    busState,
    linkedBus,
    ferryState,
    isRefreshing,
    isStale,
    isDark: sky.scheme === "dark",
    locationState,
    isFollowing,
    onFollow: function resumeFollowing() {
      setIsFollowing(true);
    },
    onLocate: locateUser,
    onToggleBuses: toggleBuses,
    onToggleFerries: toggleFerries,
    onSelect: select,
    onFocusStation: focusStation,
  };

  return (
    <div
      className={cn(
        "group/map relative flex-1 overflow-hidden bg-ios-secondary-background text-ios-label",
        getMapTheme(isDaytime === null ? null : sky.scheme),
      )}
    >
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
      <div className="pointer-events-none absolute inset-x-0 top-0 z-20 flex flex-col gap-1 px-3 pt-safe-plus-3 select-none sm:flex-row sm:items-start sm:gap-3 sm:px-4">
        <MapSearchBar
          labels={labels}
          stations={searchablePlaces}
          selectedName={selectedName}
          readNearbyStations={readNearbyStations}
          onSelectStation={selectSearchedStation}
          onClear={function clearSelection() {
            select(null);
          }}
        />
        <div className="flex min-w-0 flex-col gap-1 motion-safe:transition-[opacity,visibility] motion-safe:duration-200 max-sm:group-has-[aside[data-expanded]]/map:invisible max-sm:group-has-[aside[data-expanded]]/map:opacity-0 sm:flex-1 sm:px-1">
          <RouteChips
            labels={labels}
            routes={subwayRoutes}
            selectedRoute={selectedRoute}
            onSelectRoute={selectRoute}
          />
          <div className="flex items-center gap-2">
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
            <MapCompass labels={labels} map={map} />
          </div>
        </div>
      </div>
      <Suspense
        fallback={
          <MapOverlay {...overlayProps} snapshot={undefined} onSelectTrain={setTrainSelection} />
        }
      >
        <LiveMapContent
          {...overlayProps}
          latestSnapshot={latestSnapshot}
          snapshotTextPromise={snapshotTextPromise}
          onFocusCoordinate={focusCoordinate}
        />
      </Suspense>
    </div>
  );
}
