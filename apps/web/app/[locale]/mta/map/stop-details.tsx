"use client";
import type * as React from "react";

import { BusIcon } from "@workspace/icons/bus-icon";
import { Text } from "@workspace/ui/components/text";

import type { BusArrival, ServiceStatus, SubwayMapLabels } from "./types";
import type { BusArrivalsState } from "./use-bus-arrivals";

import { hasText } from "../../../../lib/values";
import { AlertList } from "./alert-list";
import { formatMinutesAway } from "./departure-time";
import { getRouteAlerts } from "./service-notices";
import { useClockSeconds } from "./use-clock";

interface StopDetailsProps {
  readonly arrivalsState: BusArrivalsState;
  readonly busStatus: ServiceStatus | null;
  readonly labels: SubwayMapLabels;
  readonly onSelectBus: (arrival: BusArrival) => void;
}

export function StopDetails<Props extends StopDetailsProps>({
  arrivalsState: { result, hasFailed },
  busStatus,
  labels,
  onSelectBus,
}: Readonly<Props>): React.JSX.Element {
  const nowSeconds = useClockSeconds();
  if (!result)
    return (
      <Text className="px-6 py-6 pr-20 text-ios-subheadline text-ios-secondary-label">
        {hasFailed ? labels.busesUnavailable : labels.loadingDepartures}
      </Text>
    );
  const arrivals = result.arrivals.filter(function isUpcoming(arrival) {
    return arrival.arrivalSeconds >= nowSeconds - 30;
  });
  const alerts = getRouteAlerts(
    busStatus,
    arrivals.map(function readRoute(arrival) {
      return arrival.route;
    }),
  ).filter(function affectsStop(alert) {
    return alert.stationIds.length === 0 || alert.stationIds.includes(result.stop.id);
  });

  return (
    <div className="flex flex-col">
      <header className="flex items-start gap-3 px-6 pt-5 pb-4">
        <span className="flex size-10 shrink-0 items-center justify-center rounded-full border-3 border-ios-blue text-ios-label [&_svg]:size-5">
          <BusIcon />
        </span>
        <div className="flex min-w-0 flex-col gap-0.5 pr-20">
          <Text as="h2" className="text-ios-title2 font-normal text-ios-label">
            {result.stop.name}
          </Text>
          <Text className="text-ios-subheadline text-ios-secondary-label">{labels.busStop}</Text>
        </div>
      </header>
      <section
        aria-labelledby="stop-departures-heading"
        className="flex flex-col border-t border-ios-separator py-3"
      >
        <Text
          as="h3"
          id="stop-departures-heading"
          className="px-6 pb-1 text-ios-callout font-semibold text-ios-label"
        >
          {labels.departures}
        </Text>
        {arrivals.length === 0 ? (
          <Text className="px-6 py-3 text-ios-subheadline text-ios-secondary-label">
            {labels.noBuses}
          </Text>
        ) : null}
        <ul className="m-0 list-none p-0">
          {arrivals.map(function renderArrival(arrival) {
            return (
              <li key={`${arrival.busId}:${arrival.arrivalSeconds}`}>
                <button
                  type="button"
                  className="flex w-full items-center gap-3 px-6 py-2.5 text-left outline-none hover:bg-ios-tertiary-fill focus-visible:bg-ios-tertiary-fill active:bg-ios-tertiary-fill"
                  onClick={function selectBus() {
                    onSelectBus(arrival);
                  }}
                >
                  <span
                    className="flex h-7 min-w-15 shrink-0 items-center justify-center rounded-ios-sm border-2 border-(--route-color) px-1.5 text-ios-footnote font-bold text-ios-label"
                    style={{ "--route-color": arrival.color }}
                  >
                    {arrival.route}
                  </span>
                  <Text
                    numberOfLines={1}
                    className="min-w-0 flex-1 text-ios-subheadline text-ios-label"
                  >
                    {hasText(arrival.headsign) ? `${labels.toward} ${arrival.headsign}` : ""}
                  </Text>
                  <Text className="shrink-0 text-ios-subheadline font-semibold text-ios-green tabular-nums">
                    {formatMinutesAway(arrival.arrivalSeconds, nowSeconds, labels)}
                  </Text>
                </button>
              </li>
            );
          })}
        </ul>
      </section>
      <AlertList alerts={alerts} labels={labels} />
    </div>
  );
}
