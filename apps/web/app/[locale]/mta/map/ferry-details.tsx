"use client";
import type * as React from "react";

import { FerryIcon } from "@workspace/icons/ferry-icon";
import { Text } from "@workspace/ui/components/text";

import type { LiveFerry, SubwayMapLabels } from "./types";

import { getDateTimeFormat } from "../../../../lib/intl-cache";
import { formatMinutesAway } from "./departure-time";
import { useClockSeconds } from "./use-clock";

interface FerryDetailsProps {
  readonly labels: SubwayMapLabels;
  readonly locale: string;
  readonly ferry: LiveFerry;
}

export function FerryDetails<Props extends FerryDetailsProps>({
  labels,
  locale,
  ferry,
}: Readonly<Props>): React.JSX.Element {
  const nowSeconds = useClockSeconds();
  const isLive = ferry.kind === "nyc";
  const clockFormat = getDateTimeFormat(locale, {
    hour: "numeric",
    minute: "2-digit",
    timeZone: "America/New_York",
  });

  return (
    <div className="flex flex-col">
      <header className="flex items-start gap-3 px-6 pt-5 pb-4">
        <span
          className="flex size-10 shrink-0 items-center justify-center rounded-full border-3 border-(--route-color) text-ios-label [&_svg]:size-5"
          style={{ "--route-color": ferry.color }}
        >
          <FerryIcon />
        </span>
        <div className="flex min-w-0 flex-col gap-0.5 pr-10">
          <Text as="h2" className="text-ios-title2 font-normal text-ios-label">
            {isLive ? `${labels.ferry} · ${ferry.name}` : ferry.name}
          </Text>
          <Text className="text-ios-subheadline text-ios-secondary-label">
            {labels.toward} {ferry.destination}
          </Text>
          {isLive ? (
            <Text className="flex items-center gap-1.5 text-ios-footnote font-medium text-ios-green">
              <span
                aria-hidden="true"
                className="size-2 rounded-full bg-ios-green motion-safe:animate-pulse"
              />
              {labels.live}
            </Text>
          ) : (
            <Text className="text-ios-footnote font-medium text-ios-secondary-label">
              {labels.scheduled}
            </Text>
          )}
        </div>
      </header>
      <section className="flex flex-col gap-3 border-t border-ios-separator px-6 py-4">
        {ferry.stops.length > 0 ? (
          <div className="flex flex-col gap-2">
            <Text as="h3" className="text-ios-callout font-semibold text-ios-label">
              {labels.nextStops}
            </Text>
            <ol className="m-0 flex list-none flex-col gap-2.5 p-0">
              {ferry.stops.map(function renderStop([name, arrivalSeconds]) {
                return (
                  <li key={`${name}:${arrivalSeconds}`} className="flex items-center gap-4">
                    <Text className="min-w-0 flex-1 text-ios-subheadline text-ios-label">
                      {name}
                    </Text>
                    <span className="flex shrink-0 flex-col items-end">
                      <Text className="text-ios-subheadline font-semibold text-ios-label tabular-nums">
                        {formatMinutesAway(arrivalSeconds, nowSeconds, labels)}
                      </Text>
                      <Text className="text-ios-caption1 text-ios-secondary-label tabular-nums">
                        {clockFormat.format(new Date(arrivalSeconds * 1_000))}
                      </Text>
                    </span>
                  </li>
                );
              })}
            </ol>
          </div>
        ) : null}
        <Text className="text-ios-caption1 text-ios-secondary-label">
          {isLive ? labels.ferryPositions : labels.scheduledFerryPositions}
        </Text>
      </section>
    </div>
  );
}
