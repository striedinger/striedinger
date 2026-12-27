import type * as React from "react";

import { WalkIcon } from "@workspace/icons/walk-icon";
import { Text } from "@workspace/ui/components/text";

import type { Trip, TripLeg } from "./trip-planner";
import type { SubwayMapLabels } from "./types";

import { getRouteColor } from "../route-colors";
import { TrainIcon } from "../train-icon";
import { stationById } from "./subway-map-data";

interface TripStepsProps {
  readonly clockFormat: { readonly format: (date: Date) => string };
  readonly labels: SubwayMapLabels;
  readonly trip: Trip;
  readonly onSelectTrain: (trainId: string) => void;
}

function isWorthListing(leg: TripLeg): boolean {
  return leg.kind === "ride" || leg.endSeconds > leg.startSeconds;
}

function getStationName(stationId: string | undefined): string {
  return stationById.get(stationId ?? "")?.name ?? "";
}

export function TripSteps<Props extends TripStepsProps>({
  clockFormat,
  labels,
  trip,
  onSelectTrain,
}: Readonly<Props>): React.JSX.Element {
  return (
    <ol className="m-0 flex list-none flex-col gap-4 px-4 pt-1 pb-4">
      {trip.legs.filter(isWorthListing).map(function renderLeg(leg) {
        if (leg.kind === "walk") {
          const minutes = Math.max(1, Math.round((leg.endSeconds - leg.startSeconds) / 60));
          const isTransfer = leg.fromStationId !== null && leg.toStationId !== null;
          return (
            <li key={`walk:${leg.startSeconds}`} className="flex items-center gap-3">
              <WalkIcon className="size-5.5 shrink-0 text-ios-secondary-label" />
              <Text className="text-ios-footnote text-ios-secondary-label">
                {isTransfer ? labels.changeTrains : labels.walk} · {minutes} {labels.minutes}
                {leg.toStationId !== null && !isTransfer
                  ? ` · ${getStationName(leg.toStationId)}`
                  : ""}
              </Text>
            </li>
          );
        }
        const first = leg.stops[0];
        const last = leg.stops.at(-1);
        return (
          <li key={`${leg.trainId}:${first?.[0]}`} className="flex gap-3">
            <TrainIcon route={leg.route} size="small" />
            <div
              className="flex min-w-0 flex-1 flex-col gap-1.5 border-l-3 border-(--route-color) pl-3"
              style={{ "--route-color": getRouteColor(leg.route) }}
            >
              <span className="flex justify-between gap-2 text-ios-subheadline font-semibold text-ios-label">
                <span>{getStationName(first?.[0])}</span>
                <span className="shrink-0 tabular-nums">
                  {clockFormat.format(new Date((first?.[1] ?? 0) * 1_000))}
                </span>
              </span>
              <button
                type="button"
                disabled={leg.isEstimated}
                className="self-start text-left text-ios-footnote text-ios-tint outline-none focus-visible:underline active:opacity-50 disabled:text-ios-secondary-label"
                onClick={function openTrain() {
                  onSelectTrain(leg.trainId);
                }}
              >
                {labels.toward} {getStationName(leg.destination)} · {leg.stops.length - 1}{" "}
                {labels.stops}
                {leg.isEstimated ? ` · ${labels.estimatedTime}` : ""}
              </button>
              <span className="flex justify-between gap-2 text-ios-subheadline text-ios-label">
                <span>{getStationName(last?.[0])}</span>
                <span className="shrink-0 tabular-nums">
                  {clockFormat.format(new Date((last?.[1] ?? 0) * 1_000))}
                </span>
              </span>
            </div>
          </li>
        );
      })}
    </ol>
  );
}
