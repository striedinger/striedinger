"use client";
import type * as React from "react";

import { cn } from "@workspace/ui/lib/utils";
import { Suspense, useEffect, useEffectEvent, useState } from "react";

import type { TripEnds } from "./trip-place";
import type { Trip } from "./trip-planner";
import type { MapSelection, MapStation, SubwayMapLabels } from "./types";

import { triggerHapticFeedback } from "../../../../lib/haptics";
import { decodePolyline } from "../../../../lib/mta/polyline";
import { smallestBusZoom } from "./bus-placement";
import { LiveMapContent } from "./live-map-content";
import { MapOverlay } from "./map-overlay";
import { getMapTheme } from "./map-theme";
import { MapTopBar } from "./map-top-bar";
import { SkyOverlay } from "./sky-overlay";
import { findNearbyStations } from "./station-search";
import { getRouteBounds, searchablePlaces, stationById } from "./subway-map-data";
import { serializeTrip } from "./trip-place";
import { useAdaptiveResolution } from "./use-adaptive-resolution";
import { useBusArrivals } from "./use-bus-arrivals";
import { useBusStops } from "./use-bus-stops";
import { useCityWeather } from "./use-city-weather";
import { useLinkedBus } from "./use-linked-bus";
import { useLiveBuses } from "./use-live-buses";
import { useLiveFerries } from "./use-live-ferries";
import { useLiveTrains } from "./use-live-trains";
import { useMapSelection } from "./use-map-selection";
import { useMapSky } from "./use-map-sky";
import { useServiceStatus } from "./use-service-status";
import { useSubwayMap } from "./use-subway-map";
import { useUserLocation } from "./use-user-location";
import { useVehicleFollow } from "./use-vehicle-follow";

interface SubwayMapScreenProps {
  readonly labels: SubwayMapLabels;
  readonly locale: string;
  readonly snapshotTextPromise: Promise<string | null>;
}

const linkedVehicleZoom = 14.5;
const linkedBusZoom = 16;
const linkedStopZoom = 16.5;

function ignoreUntilLoaded(): null {
  return null;
}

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

  const [openTripId, setOpenTripId] = useState<string | null>(null);
  const [bannerSlot, setBannerSlot] = useState<HTMLElement | null>(null);
  const subwayStatus = useServiceStatus("subway", true);
  const busStatus = useServiceStatus(
    "buses",
    selection?.kind === "bus" || selection?.kind === "stop",
  );

  function select(nextSelection: MapSelection | null) {
    if (nextSelection) triggerHapticFeedback();
    setIsFollowing(true);
    const leavesTrip = selection?.kind === "trip" && nextSelection !== null;
    if (nextSelection === null && openTripId !== null && selection?.kind !== "trip") {
      setOpenTripId(null);
      setSelection({ kind: "trip", id: openTripId });
      return;
    }
    if (selection === null) setOpenTripId(null);
    if (leavesTrip) setOpenTripId(nextSelection.kind === "trip" ? null : selection.id);
    setSelection(nextSelection);
  }

  function selectOnMap(nextSelection: MapSelection | null) {
    if (nextSelection !== null || selection?.kind !== "trip") select(nextSelection);
  }

  const map = useSubwayMap(
    container,
    selectedRoute,
    ferryState.routes,
    userLocation,
    sky,
    selectOnMap,
  );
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
  useBusStops(map, areBusesShown);
  const stopArrivals = useBusArrivals(
    selection?.kind === "stop" ? selection.id : null,
    map !== null,
    function showLinkedStop({ longitude, latitude }) {
      setAreBusesShown(true);
      if (map?.getBounds().contains([longitude, latitude]) !== true || map.getZoom() < 15)
        map?.jumpTo({ center: [longitude, latitude], zoom: linkedStopZoom });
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
    else if (selection?.kind === "train" || selection?.kind === "ferry")
      map?.jumpTo({ zoom: linkedVehicleZoom });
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

  function openDirections(ends: TripEnds) {
    select({ kind: "trip", id: serializeTrip(ends) });
    if (ends.from?.kind === "me" || ends.to?.kind === "me")
      locate(function keepView() {
        setIsFollowing(false);
      });
  }

  function showTrip(trip: Trip) {
    const points = trip.legs.flatMap(function readPoints(leg) {
      if (leg.kind === "walk") return [];
      return leg.stops.flatMap(function readPoint([stationId]) {
        const station = stationById.get(stationId);
        return station ? [[station.longitude, station.latitude] as const] : [];
      });
    });
    if (!map || points.length === 0) return;
    const longitudes = points.map(function readLongitude([longitude]) {
      return longitude;
    });
    const latitudes = points.map(function readLatitude([, latitude]) {
      return latitude;
    });
    const hasSidePanel = window.matchMedia("(min-width: 40rem)").matches;
    map.fitBounds(
      [
        [Math.min(...longitudes), Math.min(...latitudes)],
        [Math.max(...longitudes), Math.max(...latitudes)],
      ],
      {
        padding: hasSidePanel
          ? { top: 130, right: 90, bottom: 60, left: 460 }
          : { top: 150, right: 50, bottom: Math.round(window.innerHeight * 0.48), left: 40 },
        maxZoom: 15,
        duration: 900,
      },
    );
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
      if (selection?.kind === "bus" || selection?.kind === "stop") select(null);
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
    subwayStatus,
    busStatus,
    stopArrivals,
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
    onOpenDirections: openDirections,
  };

  return (
    <div
      className={cn(
        "group/map relative flex-1 overflow-clip bg-ios-secondary-background text-ios-label",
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
      <MapTopBar
        labels={labels}
        locale={locale}
        map={map}
        latestSnapshot={latestSnapshot}
        snapshotTextPromise={snapshotTextPromise}
        status={subwayStatus.status}
        selectedName={selectedName}
        selectedRoute={selectedRoute}
        weather={weather}
        isDaytime={isDaytime}
        isSkyShown={isSkyShown}
        setBannerSlot={setBannerSlot}
        readNearbyStations={readNearbyStations}
        onSelect={select}
        onSelectStation={selectSearchedStation}
        onSelectRoute={selectRoute}
        onOpenDirections={function openEmptyDirections() {
          openDirections({ from: { kind: "me" }, to: null });
        }}
        onToggleSky={function toggleSky() {
          setIsSkyShown(!isSkyShown);
        }}
      />
      <Suspense
        fallback={
          <MapOverlay
            {...overlayProps}
            snapshot={undefined}
            tripPlan={null}
            alertStop={null}
            onSelectTrain={setTrainSelection}
            onChooseTrip={ignoreUntilLoaded}
            onToggleStopAlert={ignoreUntilLoaded}
          />
        }
      >
        <LiveMapContent
          {...overlayProps}
          latestSnapshot={latestSnapshot}
          snapshotTextPromise={snapshotTextPromise}
          bannerSlot={bannerSlot}
          userLocation={userLocation}
          onShowTrip={showTrip}
          onFocusCoordinate={focusCoordinate}
        />
      </Suspense>
    </div>
  );
}
