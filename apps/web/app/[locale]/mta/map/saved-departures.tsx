"use client";
import type * as React from "react";

import { use } from "react";

import type { LiveTrainSnapshot, SubwayMapLabels } from "./types";

import { decodeSnapshot } from "../../../../lib/mta/snapshot-text";
import { StationDepartures } from "./station-departures";

interface SavedDeparturesProps {
  readonly labels: SubwayMapLabels;
  readonly latestSnapshot: LiveTrainSnapshot | null;
  readonly snapshotTextPromise: Promise<string | null>;
  readonly stationId: string;
}

export function SavedDepartures<Props extends SavedDeparturesProps>({
  labels,
  latestSnapshot,
  snapshotTextPromise,
  stationId,
}: Readonly<Props>): React.JSX.Element | null {
  const firstText = use(snapshotTextPromise);
  const snapshot = latestSnapshot ?? (firstText === null ? null : decodeSnapshot(firstText));
  return snapshot ? (
    <StationDepartures labels={labels} snapshot={snapshot} stationId={stationId} />
  ) : null;
}
