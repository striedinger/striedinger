"use client";
import type * as React from "react";

import type { LiveTrainSnapshot, SubwayMapLabels } from "./types";

import { TrainIcon } from "../train-icon";
import { formatMinutesAway } from "./departure-time";
import { getComplexStationIds } from "./subway-map-data";
import { getStationDepartures } from "./train-positions";
import { useClockSeconds } from "./use-clock";

interface StationDeparturesProps {
  readonly labels: SubwayMapLabels;
  readonly snapshot: LiveTrainSnapshot;
  readonly stationId: string;
}

const maximumDepartures = 3;

export function StationDepartures<Props extends StationDeparturesProps>({
  labels,
  snapshot,
  stationId,
}: Readonly<Props>): React.JSX.Element {
  const nowSeconds = useClockSeconds();
  const departures = getStationDepartures(
    [...snapshot.trains, ...snapshot.waitingTrains],
    getComplexStationIds(stationId),
    nowSeconds,
  ).slice(0, maximumDepartures);
  return (
    <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
      {departures.map(function renderDeparture(departure) {
        return (
          <span
            key={departure.trainId}
            className="flex items-center gap-1 text-ios-footnote text-ios-secondary-label tabular-nums"
          >
            <TrainIcon route={departure.route} size="small" />
            {departure.direction === "N" ? "↑" : "↓"}{" "}
            {formatMinutesAway(departure.arrivalSeconds, nowSeconds, labels)}
          </span>
        );
      })}
    </span>
  );
}
