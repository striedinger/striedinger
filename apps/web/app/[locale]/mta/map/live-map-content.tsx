"use client";
import type * as React from "react";
import type { ComponentProps } from "react";

import { use } from "react";

import type { LiveTrain, LiveTrainSnapshot } from "./types";

import { MapOverlay } from "./map-overlay";
import { trackGeometry } from "./subway-map-data";
import { locateTrain } from "./train-positions";
import { useLiveTrainLayer } from "./use-live-train-layer";

type LiveMapContentProps = Omit<ComponentProps<typeof MapOverlay>, "snapshot" | "onSelectTrain"> & {
  readonly snapshotPromise: Promise<LiveTrainSnapshot | null>;
  readonly onFocusCoordinate: (coordinate: readonly [number, number]) => void;
};

const noTrains: readonly LiveTrain[] = [];

export function LiveMapContent<Props extends LiveMapContentProps>({
  snapshotPromise,
  onFocusCoordinate,
  ...overlayProps
}: Readonly<Props>): React.JSX.Element {
  const snapshot = use(snapshotPromise);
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

  function selectTrain(trainId: string) {
    onSelect({ kind: "train", id: trainId });
    const train = snapshot?.trains.find(function isTrain(candidate) {
      return candidate.id === trainId;
    });
    const position = train ? locateTrain(train, Date.now() / 1_000, trackGeometry) : null;
    if (position) onFocusCoordinate(position.coordinate);
  }

  return <MapOverlay {...overlayProps} snapshot={snapshot} onSelectTrain={selectTrain} />;
}
