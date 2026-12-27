"use client";
import type * as React from "react";

import { CrosshairIcon } from "@workspace/icons/crosshair-icon";
import { DirectionsIcon } from "@workspace/icons/directions-icon";
import { StarIcon } from "@workspace/icons/star-icon";
import { TramIcon } from "@workspace/icons/tram-icon";
import { Text } from "@workspace/ui/components/text";
import Link from "next/link";

import type { LiveTrainSnapshot, MapStation, ServiceStatus, SubwayMapLabels } from "./types";

import { IosSkeleton } from "../../../../components/ios/ios-skeleton";
import { triggerHapticFeedback } from "../../../../lib/haptics";
import { TrainIcon } from "../train-icon";
import { AlertList } from "./alert-list";
import { formatMinutesAway } from "./departure-time";
import { OutageList } from "./outage-list";
import { getStationAlerts, getStationOutages } from "./service-notices";
import { getComplexRoutes, getComplexStationIds, stationById } from "./subway-map-data";
import { getStationDepartures, type StationDeparture } from "./train-positions";
import { useClockSeconds } from "./use-clock";
import { useSavedStations } from "./use-saved-stations";

interface StationDetailsProps {
  readonly labels: SubwayMapLabels;
  readonly station: MapStation;
  readonly snapshot: LiveTrainSnapshot | null | undefined;
  readonly locale: string;
  readonly status: ServiceStatus | null;
  readonly onCenter: () => void;
  readonly onOpenDirections: () => void;
  readonly onSelectTrain: (trainId: string) => void;
}

interface DepartureGroup {
  readonly key: string;
  readonly route: string;
  readonly direction: "N" | "S";
  readonly destination: string;
  readonly departures: StationDeparture[];
}

const placeholderRows = [0, 1, 2, 3];

function groupDepartures(departures: readonly StationDeparture[]): DepartureGroup[] {
  const groups = new Map<string, DepartureGroup>();
  for (const departure of departures) {
    const key = `${departure.route}:${departure.direction}:${departure.destination}`;
    const group = groups.get(key) ?? {
      key,
      route: departure.route,
      direction: departure.direction,
      destination: departure.destination,
      departures: [],
    };
    if (group.departures.length < 3) group.departures.push(departure);
    groups.set(key, group);
  }
  return [...groups.values()];
}

export function StationDetails<Props extends StationDetailsProps>({
  labels,
  station,
  snapshot,
  locale,
  status,
  onCenter,
  onOpenDirections,
  onSelectTrain,
}: Readonly<Props>): React.JSX.Element {
  const nowSeconds = useClockSeconds();
  const [savedStations, toggleSavedStation] = useSavedStations();
  const isSaved = savedStations.includes(station.id);
  const groups = snapshot
    ? groupDepartures(
        getStationDepartures(
          [...snapshot.trains, ...snapshot.waitingTrains],
          getComplexStationIds(station.id),
          nowSeconds,
        ),
      )
    : [];
  const routes = getComplexRoutes(station.id);
  const arrivalsHref = `/mta?${new URLSearchParams({
    latitude: station.latitude.toFixed(6),
    longitude: station.longitude.toFixed(6),
    location: station.name,
  })}`;

  return (
    <div className="flex flex-col">
      <header className="flex flex-col gap-2 px-6 pt-5 pb-4">
        <Text as="h2" className="pr-20 text-ios-title2 font-normal text-ios-label">
          {station.name}
        </Text>
        <Text className="text-ios-subheadline text-ios-secondary-label">
          {labels.subwayStation}
        </Text>
        <div className="flex flex-wrap gap-1" aria-label={routes.join(", ")}>
          {routes.map(function renderRoute(route) {
            return <TrainIcon key={route} route={route} size="small" />;
          })}
        </div>
      </header>
      <div className="flex justify-around gap-1 border-y border-ios-separator px-3 py-3">
        <button
          type="button"
          className="flex min-w-0 flex-1 flex-col items-center gap-1.5 rounded-ios-sm text-ios-tint outline-none focus-visible:ring-2 focus-visible:ring-ios-tint/50 active:opacity-50"
          onClick={onOpenDirections}
        >
          <span className="flex size-10 items-center justify-center rounded-full border border-ios-separator [&_svg]:size-5">
            <DirectionsIcon />
          </span>
          <Text className="text-center text-ios-caption1 font-medium text-ios-label">
            {labels.directions}
          </Text>
        </button>
        <button
          type="button"
          aria-pressed={isSaved}
          className="flex min-w-0 flex-1 flex-col items-center gap-1.5 rounded-ios-sm text-ios-tint outline-none focus-visible:ring-2 focus-visible:ring-ios-tint/50 active:opacity-50"
          onClick={function toggleSaved() {
            triggerHapticFeedback();
            toggleSavedStation(station.id);
          }}
        >
          <span className="flex size-10 items-center justify-center rounded-full border border-ios-separator [&_svg]:size-5">
            <StarIcon className={isSaved ? "fill-current text-ios-yellow" : undefined} />
          </span>
          <Text className="text-center text-ios-caption1 font-medium text-ios-label">
            {isSaved ? labels.saved : labels.save}
          </Text>
        </button>
        <button
          type="button"
          className="flex min-w-0 flex-1 flex-col items-center gap-1.5 rounded-ios-sm text-ios-tint outline-none focus-visible:ring-2 focus-visible:ring-ios-tint/50 active:opacity-50"
          onClick={onCenter}
        >
          <span className="flex size-10 items-center justify-center rounded-full border border-ios-separator [&_svg]:size-5">
            <CrosshairIcon />
          </span>
          <Text className="text-ios-caption1 font-medium text-ios-label">{labels.centerOnMap}</Text>
        </button>
        <Link
          href={arrivalsHref}
          className="flex min-w-0 flex-1 flex-col items-center gap-1.5 rounded-ios-sm text-ios-tint outline-none focus-visible:ring-2 focus-visible:ring-ios-tint/50 active:opacity-50"
        >
          <span className="flex size-10 items-center justify-center rounded-full border border-ios-separator [&_svg]:size-5">
            <TramIcon />
          </span>
          <Text className="text-center text-ios-caption1 font-medium text-ios-label">
            {labels.nearbyArrivals}
          </Text>
        </Link>
      </div>
      <AlertList alerts={getStationAlerts(status, station.id)} labels={labels} />
      <OutageList labels={labels} locale={locale} outages={getStationOutages(status, station.id)} />
      <section aria-labelledby="station-departures-heading" className="flex flex-col py-3">
        <Text
          as="h3"
          id="station-departures-heading"
          className="px-6 pb-1 text-ios-callout font-semibold text-ios-label"
        >
          {labels.departures}
        </Text>
        {snapshot === undefined ? (
          <div aria-label={labels.loadingDepartures} className="flex flex-col">
            {placeholderRows.map(function renderPlaceholder(row) {
              return (
                <div key={row} className="flex items-center gap-3 px-6 py-3">
                  <IosSkeleton className="size-8 shrink-0 rounded-full" />
                  <div className="flex flex-1 flex-col gap-1.5">
                    <IosSkeleton className="h-4 w-3/5" />
                    <IosSkeleton className="h-3 w-1/4" />
                  </div>
                  <IosSkeleton className="h-5 w-12" />
                </div>
              );
            })}
          </div>
        ) : null}
        {snapshot === null ? (
          <Text role="alert" className="px-6 py-3 text-ios-subheadline text-ios-red">
            {labels.liveUnavailable}
          </Text>
        ) : null}
        {snapshot && groups.length === 0 ? (
          <Text className="px-6 py-3 text-ios-subheadline text-ios-secondary-label">
            {labels.noDepartures}
          </Text>
        ) : null}
        <ul className="m-0 list-none p-0">
          {groups.map(function renderGroup<GroupType extends DepartureGroup>(
            group: Readonly<GroupType>,
          ) {
            const [firstDeparture, ...laterDepartures] = group.departures;
            const destinationName = stationById.get(group.destination)?.name ?? "";
            return (
              <li key={group.key}>
                <button
                  type="button"
                  className="flex w-full items-center gap-3 px-6 py-2.5 text-left outline-none hover:bg-ios-tertiary-fill focus-visible:bg-ios-tertiary-fill active:bg-ios-tertiary-fill"
                  onClick={function selectFirstTrain() {
                    if (firstDeparture) onSelectTrain(firstDeparture.trainId);
                  }}
                >
                  <TrainIcon route={group.route} />
                  <span className="flex min-w-0 flex-1 flex-col">
                    <Text numberOfLines={1} className="text-ios-subheadline text-ios-label">
                      {labels.toward} {destinationName}
                    </Text>
                    <Text className="text-ios-footnote text-ios-secondary-label">
                      {group.direction === "N" ? labels.northbound : labels.southbound}
                    </Text>
                  </span>
                  <span className="flex shrink-0 flex-col items-end">
                    {firstDeparture ? (
                      <Text className="text-ios-subheadline font-semibold text-ios-green tabular-nums">
                        {formatMinutesAway(firstDeparture.arrivalSeconds, nowSeconds, labels)}
                      </Text>
                    ) : null}
                    {laterDepartures.length > 0 ? (
                      <Text className="text-ios-footnote text-ios-secondary-label tabular-nums">
                        {laterDepartures
                          .map(function formatDeparture(departure) {
                            return formatMinutesAway(departure.arrivalSeconds, nowSeconds, labels);
                          })
                          .join(", ")}
                      </Text>
                    ) : null}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      </section>
    </div>
  );
}
