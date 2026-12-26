"use client";
import type * as React from "react";

import { Text } from "@workspace/ui/components/text";
import { cn } from "@workspace/ui/lib/utils";

import type { LiveTrain, SubwayMapLabels } from "./types";

import { getDateTimeFormat } from "../../../../lib/intl-cache";
import { getRouteColor } from "../route-colors";
import { TrainIcon } from "../train-icon";
import { formatMinutesAway } from "./departure-time";
import { stationById } from "./subway-map-data";
import { getUpcomingStops } from "./train-positions";
import { useClockSeconds } from "./use-clock";

interface TrainDetailsProps {
  readonly labels: SubwayMapLabels;
  readonly locale: string;
  readonly train: LiveTrain;
  readonly isWaiting: boolean;
  readonly onSelectStation: (stationId: string) => void;
}

export function TrainDetails<Props extends TrainDetailsProps>({
  labels,
  locale,
  train,
  isWaiting,
  onSelectStation,
}: Readonly<Props>): React.JSX.Element {
  const nowSeconds = useClockSeconds();
  const upcomingStops = getUpcomingStops(train, nowSeconds);
  const destinationName = stationById.get(train.destination)?.name ?? "";
  const clockFormat = getDateTimeFormat(locale, {
    hour: "numeric",
    minute: "2-digit",
    timeZone: "America/New_York",
  });

  return (
    <div className="flex flex-col">
      <header className="flex items-start gap-3 px-6 pt-5 pb-4">
        <TrainIcon route={train.route} />
        <div className="flex min-w-0 flex-col gap-0.5 pr-20">
          <Text as="h2" className="text-ios-title2 font-normal text-ios-label">
            {labels.line} {train.route}
          </Text>
          <Text className="text-ios-subheadline text-ios-secondary-label">
            {labels.toward} {destinationName}
          </Text>
          {isWaiting ? (
            <Text className="text-ios-footnote font-medium text-ios-secondary-label">
              {labels.scheduled}
            </Text>
          ) : (
            <Text className="flex items-center gap-1.5 text-ios-footnote font-medium text-ios-green">
              <span
                aria-hidden="true"
                className="size-2 rounded-full bg-ios-green motion-safe:animate-pulse"
              />
              {labels.live}
            </Text>
          )}
        </div>
      </header>
      <section
        aria-labelledby="train-stops-heading"
        className="flex flex-col border-t border-ios-separator py-3"
      >
        <Text
          as="h3"
          id="train-stops-heading"
          className="px-6 pb-2 text-ios-callout font-semibold text-ios-label"
        >
          {labels.nextStops}
        </Text>
        <ol
          className="relative m-0 list-none p-0"
          style={{ "--route-color": getRouteColor(train.route) }}
        >
          {upcomingStops.map(function renderStop([stationId, arrivalSeconds], index) {
            const isLast = index === upcomingStops.length - 1;
            return (
              <li key={stationId} className="relative">
                <span
                  aria-hidden="true"
                  className={cn(
                    "absolute left-9 w-1 -translate-x-1/2 bg-(--route-color)",
                    index === 0 ? "top-1/2" : "top-0",
                    isLast ? "bottom-1/2" : "bottom-0",
                  )}
                />
                <button
                  type="button"
                  className="relative flex w-full items-center gap-4 py-2.5 pr-6 pl-7 text-left outline-none hover:bg-ios-tertiary-fill focus-visible:bg-ios-tertiary-fill active:bg-ios-tertiary-fill"
                  onClick={function selectStop() {
                    onSelectStation(stationId);
                  }}
                >
                  <span
                    aria-hidden="true"
                    className="size-4 shrink-0 rounded-full border-3 border-(--route-color) bg-ios-grouped-cell"
                  />
                  <Text
                    numberOfLines={1}
                    className="min-w-0 flex-1 text-ios-subheadline text-ios-label"
                  >
                    {stationById.get(stationId)?.name ?? stationId}
                  </Text>
                  <span className="flex shrink-0 flex-col items-end">
                    <Text className="text-ios-subheadline font-semibold text-ios-label tabular-nums">
                      {formatMinutesAway(arrivalSeconds, nowSeconds, labels)}
                    </Text>
                    <Text className="text-ios-caption1 text-ios-secondary-label tabular-nums">
                      {clockFormat.format(new Date(arrivalSeconds * 1_000))}
                    </Text>
                  </span>
                </button>
              </li>
            );
          })}
        </ol>
        <Text className="px-6 pt-3 text-ios-caption1 text-ios-secondary-label">
          {labels.estimatedPositions}
        </Text>
      </section>
    </div>
  );
}
