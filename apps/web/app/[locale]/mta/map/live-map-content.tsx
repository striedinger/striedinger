"use client";
import type * as React from "react";
import type { ComponentProps } from "react";

import { use } from "react";

import type { LiveTrain, LiveTrainSnapshot } from "./types";

import { decodeSnapshot } from "../../../../lib/mta/snapshot-text";
import { MapOverlay } from "./map-overlay";
import { stationById, trackGeometry } from "./subway-map-data";
import { findTrain, locateTrain } from "./train-positions";
import { useLiveTrainLayer } from "./use-live-train-layer";
import { useMapHighlight } from "./use-map-highlight";

type LiveMapContentProps = Omit<ComponentProps<typeof MapOverlay>, "snapshot" | "onSelectTrain"> & {
  readonly latestSnapshot: LiveTrainSnapshot | null;
  readonly snapshotTextPromise: Promise<string | null>;
  readonly onFocusCoordinate: (coordinate: readonly [number, number]) => void;
};

const noTrains: readonly LiveTrain[] = [];

export function LiveMapContent<Props extends LiveMapContentProps>({
  latestSnapshot,
  snapshotTextPromise,
  onFocusCoordinate,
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
  useMapHighlight(map, station, train);

  function selectTrain(trainId: string) {
    onSelect({ kind: "train", id: trainId });
    const nextTrain = findTrain(snapshot, trainId);
    const position = nextTrain ? locateTrain(nextTrain, Date.now() / 1_000, trackGeometry) : null;
    if (position) onFocusCoordinate(position.coordinate);
  }

  return <MapOverlay {...overlayProps} snapshot={snapshot} onSelectTrain={selectTrain} />;
}
