"use client";
import type * as React from "react";
import type { ComponentProps } from "react";

import { use, useEffect, useEffectEvent } from "react";
import { createPortal } from "react-dom";

import type { Trip } from "./trip-planner";
import type { LiveTrain, LiveTrainSnapshot, UserLocation } from "./types";

import { triggerHapticFeedback } from "../../../../lib/haptics";
import { decodeSnapshot } from "../../../../lib/mta/snapshot-text";
import { MapOverlay } from "./map-overlay";
import { StopAlertBanner } from "./stop-alert-banner";
import { stationById, trackGeometry } from "./subway-map-data";
import { findTrain, locateTrain } from "./train-positions";
import { useLiveTrainLayer } from "./use-live-train-layer";
import { useMapHighlight } from "./use-map-highlight";
import { useStopAlert } from "./use-stop-alert";
import { useTripPlan } from "./use-trip-plan";

type LiveMapContentProps = Omit<
  ComponentProps<typeof MapOverlay>,
  "snapshot" | "onSelectTrain" | "tripPlan" | "onChooseTrip" | "alertStop" | "onToggleStopAlert"
> & {
  readonly latestSnapshot: LiveTrainSnapshot | null;
  readonly snapshotTextPromise: Promise<string | null>;
  readonly bannerSlot: HTMLElement | null;
  readonly userLocation: UserLocation | null;
  readonly onShowTrip: (trip: Trip) => void;
  readonly onFocusCoordinate: (coordinate: readonly [number, number]) => void;
};

const noTrains: readonly LiveTrain[] = [];

export function LiveMapContent<Props extends LiveMapContentProps>({
  latestSnapshot,
  snapshotTextPromise,
  onFocusCoordinate,
  bannerSlot,
  userLocation,
  onShowTrip,
  ...overlayProps
}: Readonly<Props>): React.JSX.Element {
  const firstText = use(snapshotTextPromise);
  const firstSnapshot = firstText === null ? null : decodeSnapshot(firstText);
  const snapshot = latestSnapshot ?? firstSnapshot;
  const { map, selection, selectedRoute, busState, ferryState, isDark, onSelect } = overlayProps;
  useLiveTrainLayer(
    map,
    {
      trains: snapshot?.trains ?? noTrains,
      buses: busState.buses,
      ferries: ferryState.ferries,
    },
    selectedRoute,
    selection,
    isDark,
  );

  const station = selection?.kind === "station" ? stationById.get(selection.id) : undefined;
  const train = selection?.kind === "train" ? findTrain(snapshot, selection.id) : undefined;
  const stop = selection?.kind === "stop" ? (overlayProps.stopArrivals.result?.stop ?? null) : null;
  const tripId = selection?.kind === "trip" ? selection.id : null;
  const tripPlan = useTripPlan(tripId, snapshot, userLocation);
  const stopAlert = useStopAlert(snapshot);
  useMapHighlight(map, station, train, stop, tripPlan.chosenTrip);

  const focusKey = tripPlan.chosenTrip ? `${tripId}|${tripPlan.chosenKey}` : null;
  const showChosenTrip = useEffectEvent(function showChosenTrip() {
    if (tripPlan.chosenTrip) onShowTrip(tripPlan.chosenTrip);
  });
  useEffect(
    function showTripOnMap() {
      if (map && focusKey !== null) showChosenTrip();
    },
    [map, focusKey],
  );

  function selectTrain(trainId: string) {
    onSelect({ kind: "train", id: trainId });
    const nextTrain = findTrain(snapshot, trainId);
    const position = nextTrain ? locateTrain(nextTrain, Date.now() / 1_000, trackGeometry) : null;
    if (position) onFocusCoordinate(position.coordinate);
  }

  return (
    <>
      <MapOverlay
        {...overlayProps}
        snapshot={snapshot}
        tripPlan={tripPlan}
        alertStop={stopAlert.alert}
        onSelectTrain={selectTrain}
        onChooseTrip={tripPlan.choose}
        onToggleStopAlert={function toggleStopAlert(alertTrain, stationId) {
          triggerHapticFeedback();
          stopAlert.toggle(alertTrain, stationId);
        }}
      />
      {stopAlert.alert && bannerSlot
        ? createPortal(
            <StopAlertBanner
              alert={stopAlert.alert}
              labels={overlayProps.labels}
              onCancel={stopAlert.cancel}
            />,
            bannerSlot,
          )
        : null}
    </>
  );
}
