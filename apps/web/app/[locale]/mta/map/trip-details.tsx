"use client";
import type * as React from "react";

import { ArrowUpDownIcon } from "@workspace/icons/arrow-up-down-icon";
import { WalkIcon } from "@workspace/icons/walk-icon";
import { Text } from "@workspace/ui/components/text";
import { cn } from "@workspace/ui/lib/utils";

import type { TripEnds } from "./trip-place";
import type { ServiceStatus, SubwayMapLabels } from "./types";
import type { TripPlan } from "./use-trip-plan";
import type { LocationState } from "./use-user-location";

import { getDateTimeFormat } from "../../../../lib/intl-cache";
import { TrainIcon } from "../train-icon";
import { AlertList } from "./alert-list";
import { PlaceField } from "./place-field";
import { getRouteAlerts } from "./service-notices";
import { TripSteps } from "./trip-steps";

interface TripDetailsProps {
  readonly labels: SubwayMapLabels;
  readonly locale: string;
  readonly locationState: LocationState;
  readonly plan: TripPlan;
  readonly status: ServiceStatus | null;
  readonly onChangeEnds: (ends: TripEnds) => void;
  readonly onChooseTrip: (key: string) => void;
  readonly onLocate: () => void;
  readonly onSelectTrain: (trainId: string) => void;
}

export function TripDetails<Props extends TripDetailsProps>({
  labels,
  locale,
  locationState,
  plan,
  status,
  onChangeEnds,
  onChooseTrip,
  onLocate,
  onSelectTrain,
}: Readonly<Props>): React.JSX.Element {
  const { ends, trips, chosenTrip } = plan;
  const clockFormat = getDateTimeFormat(locale, {
    hour: "numeric",
    minute: "2-digit",
    timeZone: "America/New_York",
  });
  const chosenRoutes = (chosenTrip?.legs ?? []).flatMap(function readRoute(leg) {
    return leg.kind === "ride" ? [leg.route] : [];
  });
  const chosenStations = new Set(
    (chosenTrip?.legs ?? []).flatMap(function readStations(leg) {
      return leg.kind === "ride"
        ? leg.stops.map(function readStation([stationId]) {
            return stationId;
          })
        : [];
    }),
  );
  const alerts = getRouteAlerts(status, chosenRoutes).filter(function isOnTheWay(alert) {
    return (
      alert.stationIds.length === 0 ||
      alert.stationIds.some(function isPassed(stationId) {
        return chosenStations.has(stationId);
      })
    );
  });

  return (
    <div className="flex flex-col">
      <Text as="h2" className="px-6 pt-5 pr-28 pb-4 text-ios-title2 font-normal text-ios-label">
        {labels.directions}
      </Text>
      <div className="flex items-center gap-2 px-4 pb-4">
        <div className="flex min-w-0 flex-1 flex-col gap-2">
          <PlaceField
            label={labels.chooseStart}
            labels={labels}
            place={ends.from}
            onChange={function changeStart(from) {
              onChangeEnds({ from, to: ends.to });
            }}
          />
          <PlaceField
            label={labels.chooseDestination}
            labels={labels}
            place={ends.to}
            onChange={function changeDestination(to) {
              onChangeEnds({ from: ends.from, to });
            }}
          />
        </div>
        <button
          type="button"
          aria-label={labels.swapPlaces}
          className="flex size-11 shrink-0 items-center justify-center rounded-full text-ios-tint outline-none hover:bg-ios-tertiary-fill focus-visible:ring-2 focus-visible:ring-ios-tint/50 active:opacity-50 [&_svg]:size-5.5"
          onClick={function swapEnds() {
            onChangeEnds({ from: ends.to, to: ends.from });
          }}
        >
          <ArrowUpDownIcon />
        </button>
      </div>
      {plan.needsLocation ? (
        <div className="px-6 pb-4">
          {locationState === "loading" || locationState === "error" ? (
            <output className="block pb-2 text-ios-subheadline text-ios-secondary-label">
              {locationState === "loading" ? labels.locating : labels.locationError}
            </output>
          ) : null}
          {locationState === "loading" ? null : (
            <button
              type="button"
              className="h-11 rounded-full bg-ios-tint px-5 text-ios-subheadline font-semibold text-(--ios-on-tint) outline-none focus-visible:ring-2 focus-visible:ring-ios-tint/50 active:opacity-60"
              onClick={onLocate}
            >
              {labels.showLocation}
            </button>
          )}
        </div>
      ) : null}
      {plan.isReady && trips.length === 0 ? (
        <Text className="px-6 pb-4 text-ios-subheadline text-ios-secondary-label">
          {labels.noTrips}
        </Text>
      ) : null}
      <ul className="m-0 list-none border-t border-ios-separator p-0">
        {trips.map(function renderTrip(trip) {
          const isChosen = trip === chosenTrip;
          const minutes = Math.max(1, Math.round((trip.endSeconds - trip.startSeconds) / 60));
          return (
            <li
              key={trip.key}
              className={cn("border-b border-ios-separator", isChosen && "bg-ios-tertiary-fill/50")}
            >
              <button
                type="button"
                aria-expanded={isChosen}
                className="flex w-full items-center gap-3 px-4 py-3 text-left outline-none hover:bg-ios-tertiary-fill focus-visible:bg-ios-tertiary-fill active:bg-ios-tertiary-fill"
                onClick={function chooseTrip() {
                  onChooseTrip(trip.key);
                }}
              >
                <span className="flex min-w-0 flex-1 flex-col gap-1.5">
                  <span className="flex flex-wrap items-center gap-1">
                    {trip.rideCount === 0 ? (
                      <WalkIcon className="size-5.5 text-ios-secondary-label" />
                    ) : null}
                    {trip.legs.map(function renderRoute(leg) {
                      return leg.kind === "ride" ? (
                        <TrainIcon
                          key={`${leg.trainId}:${leg.stops[0]?.[0]}`}
                          route={leg.route}
                          size="small"
                        />
                      ) : null;
                    })}
                  </span>
                  <Text className="text-ios-footnote text-ios-secondary-label tabular-nums">
                    {clockFormat.format(new Date(trip.startSeconds * 1_000))} –{" "}
                    {clockFormat.format(new Date(trip.endSeconds * 1_000))}
                  </Text>
                </span>
                <Text className="shrink-0 text-ios-callout font-semibold text-ios-label tabular-nums">
                  {minutes} {labels.minutes}
                </Text>
              </button>
              {isChosen ? (
                <TripSteps
                  clockFormat={clockFormat}
                  labels={labels}
                  trip={trip}
                  onSelectTrain={onSelectTrain}
                />
              ) : null}
            </li>
          );
        })}
      </ul>
      <AlertList alerts={alerts} labels={labels} />
      {trips.length > 0 ? (
        <Text className="px-6 py-3 text-ios-caption1 text-ios-secondary-label">
          {labels.tripNote}
        </Text>
      ) : null}
    </div>
  );
}
