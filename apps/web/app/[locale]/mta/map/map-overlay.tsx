"use client";
import type { Map as MapLibreMap } from "maplibre-gl";
import type * as React from "react";

import { Text } from "@workspace/ui/components/text";
import { cn } from "@workspace/ui/lib/utils";
import { useState } from "react";

import type { LiveTrainSnapshot, MapSelection, SubwayMapLabels } from "./types";
import type { LinkedBus } from "./use-linked-bus";
import type { LiveBusState } from "./use-live-buses";
import type { LiveFerryState } from "./use-live-ferries";

import { BusDetails } from "./bus-details";
import { FerryDetails } from "./ferry-details";
import { FollowButton } from "./follow-button";
import { LiveStatus } from "./live-status";
import { MapControls } from "./map-controls";
import { PlacePanel } from "./place-panel";
import { ShareButton } from "./share-button";
import { getShareTitle } from "./share-title";
import { StationDetails } from "./station-details";
import { stationById } from "./subway-map-data";
import { TrainDetails } from "./train-details";
import { findTrain } from "./train-positions";

interface MapOverlayProps {
  readonly labels: SubwayMapLabels;
  readonly locale: string;
  readonly map: MapLibreMap | null;
  readonly snapshot: LiveTrainSnapshot | null | undefined;
  readonly selection: MapSelection | null;
  readonly selectedRoute: string | null;
  readonly busState: LiveBusState;
  readonly linkedBus: LinkedBus;
  readonly ferryState: LiveFerryState;
  readonly isRefreshing: boolean;
  readonly isStale: boolean;
  readonly isDark: boolean;
  readonly locationState: "idle" | "loading" | "active" | "error";
  readonly isFollowing: boolean;
  readonly onFollow: () => void;
  readonly onLocate: () => void;
  readonly onToggleBuses: () => void;
  readonly onToggleFerries: () => void;
  readonly onSelect: (selection: MapSelection | null) => void;
  readonly onFocusStation: (stationId: string) => void;
  readonly onSelectTrain: (trainId: string) => void;
}

export function MapOverlay<Props extends MapOverlayProps>({
  labels,
  locale,
  map,
  snapshot,
  selection,
  selectedRoute,
  busState,
  linkedBus,
  ferryState,
  isRefreshing,
  isStale,
  isDark,
  locationState,
  isFollowing,
  onFollow,
  onLocate,
  onToggleBuses,
  onToggleFerries,
  onSelect,
  onFocusStation,
  onSelectTrain,
}: Readonly<Props>): React.JSX.Element {
  const [controls, setControls] = useState<HTMLElement | null>(null);
  const [lastSelection, setLastSelection] = useState(selection);
  if (selection && selection !== lastSelection) setLastSelection(selection);
  const shownSelection = selection ?? lastSelection;
  const station =
    shownSelection?.kind === "station" ? stationById.get(shownSelection.id) : undefined;
  const train =
    shownSelection?.kind === "train" ? findTrain(snapshot, shownSelection.id) : undefined;
  const bus =
    shownSelection?.kind === "bus"
      ? (busState.buses.find(function isSelectedBus(candidate) {
          return candidate.id === shownSelection.id;
        }) ?? (busState.status === "live" ? undefined : (linkedBus.bus ?? undefined)))
      : undefined;
  const ferry =
    shownSelection?.kind === "ferry"
      ? ferryState.ferries.find(function isSelectedFerry(candidate) {
          return candidate.id === shownSelection.id;
        })
      : undefined;
  const visibleTrainCount =
    snapshot?.trains.filter(function matchesRoute(candidate) {
      return selectedRoute === null || candidate.route === selectedRoute;
    }).length ?? 0;

  const vehicle = train ?? bus ?? ferry;
  const shareTitle = getShareTitle({ station, train, bus, ferry }, labels);
  const hasChangedRoute =
    shownSelection !== null &&
    "route" in shownSelection &&
    vehicle !== undefined &&
    shownSelection.route !== vehicle.route;

  const busMessage = {
    searching: labels.findingBus,
    found: labels.busGone,
    missing: labels.busGone,
    error: labels.busesUnavailable,
  }[linkedBus.status];

  function closePanel() {
    onSelect(null);
  }

  function removePanel() {
    setLastSelection(null);
  }

  return (
    <div className="pointer-events-none absolute inset-x-0 bottom-0 z-10 flex flex-col gap-3 select-none">
      <div
        ref={setControls}
        className="flex items-end justify-between gap-3 px-3 sm:px-6 sm:pb-safe-min-6"
      >
        <div className="min-w-0 sm:ml-auto sm:max-w-sm">
          {selection === null ? (
            <LiveStatus
              labels={labels}
              locale={locale}
              snapshot={snapshot}
              visibleTrainCount={visibleTrainCount}
              busState={busState}
              ferryState={ferryState}
              isRefreshing={isRefreshing}
              isStale={isStale}
            />
          ) : null}
          {selection && vehicle && !isFollowing ? (
            <FollowButton labels={labels} onFollow={onFollow} />
          ) : null}
        </div>
        <MapControls
          labels={labels}
          map={map}
          areBusesShown={busState.status !== "off"}
          areFerriesShown={ferryState.status !== "off"}
          locationState={locationState}
          onLocate={onLocate}
          onToggleBuses={onToggleBuses}
          onToggleFerries={onToggleFerries}
        />
      </div>
      <Text
        className={cn(
          "pointer-events-auto px-4 pb-safe-min-2 text-center text-ios-caption2 sm:absolute sm:right-24 sm:bottom-1 sm:pb-0 sm:text-right",
          isDark ? "text-white/60" : "text-black/55",
        )}
      >
        © OpenFreeMap © OpenMapTiles © OpenStreetMap · MTA · NYC Ferry · NYC DOT · NWS
      </Text>
      {shownSelection === null ? null : (
        <PlacePanel
          contentKey={`${shownSelection.kind}:${shownSelection.id}`}
          controls={controls}
          isOpen={selection !== null}
          labels={labels}
          actions={
            shareTitle === null ? null : (
              <ShareButton
                key={`${shownSelection.kind}:${shownSelection.id}`}
                labels={labels}
                route={(bus ?? ferry)?.route ?? null}
                title={shareTitle}
              />
            )
          }
          onClose={closePanel}
          onHidden={removePanel}
        >
          {hasChangedRoute ? (
            <output className="mx-6 mt-5 block pr-20 text-ios-footnote text-ios-secondary-label">
              {labels.routeChanged}
            </output>
          ) : null}
          {station ? (
            <StationDetails
              labels={labels}
              station={station}
              snapshot={snapshot}
              onCenter={function centerStation() {
                onFocusStation(station.id);
              }}
              onSelectTrain={onSelectTrain}
            />
          ) : null}
          {train ? (
            <TrainDetails
              labels={labels}
              locale={locale}
              train={train}
              isWaiting={snapshot?.waitingTrains.includes(train) === true}
              onSelectStation={onFocusStation}
            />
          ) : null}
          {bus ? <BusDetails labels={labels} bus={bus} /> : null}
          {ferry ? <FerryDetails labels={labels} locale={locale} ferry={ferry} /> : null}
          {shownSelection.kind === "ferry" && !ferry ? (
            <Text className="px-6 py-6 text-ios-subheadline text-ios-secondary-label">
              {labels.ferryGone}
            </Text>
          ) : null}
          {shownSelection.kind === "bus" && !bus ? (
            <Text className="px-6 py-6 text-ios-subheadline text-ios-secondary-label">
              {busMessage}
            </Text>
          ) : null}
          {shownSelection.kind === "train" && !train ? (
            <Text className="px-6 py-6 text-ios-subheadline text-ios-secondary-label">
              {snapshot === undefined ? labels.loadingDepartures : labels.trainGone}
            </Text>
          ) : null}
        </PlacePanel>
      )}
    </div>
  );
}
