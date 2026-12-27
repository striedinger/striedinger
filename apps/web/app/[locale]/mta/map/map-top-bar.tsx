"use client";
import type { Map as MapLibreMap } from "maplibre-gl";
import type * as React from "react";

import { Suspense } from "react";

import type {
  CityWeather,
  LiveTrainSnapshot,
  MapSelection,
  MapStation,
  ServiceStatus,
  SubwayMapLabels,
} from "./types";

import { AlertsPill } from "./alerts-pill";
import { MapCompass } from "./map-compass";
import { MapSearchBar } from "./map-search-bar";
import { RouteChips } from "./route-chips";
import { SavedDepartures } from "./saved-departures";
import { getDisruptedRoutes } from "./service-notices";
import { searchablePlaces, subwayRoutes } from "./subway-map-data";
import { WeatherPill } from "./weather-pill";

interface MapTopBarProps {
  readonly labels: SubwayMapLabels;
  readonly locale: string;
  readonly map: MapLibreMap | null;
  readonly latestSnapshot: LiveTrainSnapshot | null;
  readonly snapshotTextPromise: Promise<string | null>;
  readonly status: ServiceStatus | null;
  readonly selectedName: string | null;
  readonly selectedRoute: string | null;
  readonly weather: CityWeather | null;
  readonly isDaytime: boolean | null;
  readonly isSkyShown: boolean;
  readonly setBannerSlot: React.RefCallback<HTMLElement>;
  readonly readNearbyStations: () => readonly MapStation[];
  readonly onSelect: (selection: MapSelection | null) => void;
  readonly onSelectStation: (station: MapStation) => void;
  readonly onSelectRoute: (route: string | null) => void;
  readonly onOpenDirections: () => void;
  readonly onToggleSky: () => void;
}

export function MapTopBar<Props extends MapTopBarProps>({
  labels,
  locale,
  map,
  latestSnapshot,
  snapshotTextPromise,
  status,
  selectedName,
  selectedRoute,
  weather,
  isDaytime,
  isSkyShown,
  setBannerSlot,
  readNearbyStations,
  onSelect,
  onSelectStation,
  onSelectRoute,
  onOpenDirections,
  onToggleSky,
}: Readonly<Props>): React.JSX.Element {
  return (
    <div className="pointer-events-none absolute inset-x-0 top-0 z-20 flex flex-col gap-1 px-3 pt-safe-plus-3 select-none sm:flex-row sm:items-start sm:gap-3 sm:px-4">
      <MapSearchBar
        labels={labels}
        stations={searchablePlaces}
        selectedName={selectedName}
        readNearbyStations={readNearbyStations}
        onSelectStation={onSelectStation}
        onOpenDirections={onOpenDirections}
        renderDepartures={function renderDepartures(stationId) {
          return (
            <Suspense fallback={null}>
              <SavedDepartures
                labels={labels}
                latestSnapshot={latestSnapshot}
                snapshotTextPromise={snapshotTextPromise}
                stationId={stationId}
              />
            </Suspense>
          );
        }}
        onClear={function clearSelection() {
          onSelect(null);
        }}
      />
      <div className="flex min-w-0 flex-col gap-1 sm:flex-1 sm:px-1">
        <div className="flex min-w-0 flex-col gap-1 motion-safe:transition-[opacity,visibility] motion-safe:duration-200 max-sm:group-has-[aside[data-expanded]]/map:invisible max-sm:group-has-[aside[data-expanded]]/map:opacity-0">
          <RouteChips
            labels={labels}
            disruptedRoutes={getDisruptedRoutes(status)}
            routes={subwayRoutes}
            selectedRoute={selectedRoute}
            onSelectRoute={onSelectRoute}
          />
          <div className="flex items-center gap-2">
            {isDaytime === null ? null : (
              <WeatherPill
                labels={labels}
                locale={locale}
                weather={weather}
                isDaytime={isDaytime}
                isShown={isSkyShown}
                onToggle={onToggleSky}
              />
            )}
            <AlertsPill
              count={status?.alerts.length ?? 0}
              labels={labels}
              onOpen={function openAlerts() {
                onSelect({ kind: "alerts", id: "all" });
              }}
            />
            <MapCompass labels={labels} map={map} />
          </div>
        </div>
        <div ref={setBannerSlot} className="flex pt-1 empty:hidden" />
      </div>
    </div>
  );
}
