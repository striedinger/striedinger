"use client";
import type * as React from "react";

import { BusIcon } from "@workspace/icons/bus-icon";
import { Text } from "@workspace/ui/components/text";

import type { LiveBus, ServiceStatus, SubwayMapLabels } from "./types";

import { hasText } from "../../../../lib/values";
import { AlertList } from "./alert-list";
import { getRouteAlerts } from "./service-notices";

interface BusDetailsProps {
  readonly labels: SubwayMapLabels;
  readonly bus: LiveBus;
  readonly status: ServiceStatus | null;
}

export function BusDetails<Props extends BusDetailsProps>({
  labels,
  bus,
  status,
}: Readonly<Props>): React.JSX.Element {
  return (
    <div className="flex flex-col">
      <header className="flex items-start gap-3 px-6 pt-5 pb-4">
        <span
          className="flex size-10 shrink-0 items-center justify-center rounded-full border-3 border-(--route-color) text-ios-label [&_svg]:size-5"
          style={{ "--route-color": bus.color }}
        >
          <BusIcon />
        </span>
        <div className="flex min-w-0 flex-col gap-0.5 pr-20">
          <Text as="h2" className="text-ios-title2 font-normal text-ios-label">
            {labels.bus} {bus.route}
          </Text>
          {hasText(bus.headsign) ? (
            <Text className="text-ios-subheadline text-ios-secondary-label">
              {labels.toward} {bus.headsign}
            </Text>
          ) : null}
          <Text className="flex items-center gap-1.5 text-ios-footnote font-medium text-ios-green">
            <span
              aria-hidden="true"
              className="size-2 rounded-full bg-ios-green motion-safe:animate-pulse"
            />
            {labels.live}
          </Text>
        </div>
      </header>
      <AlertList alerts={getRouteAlerts(status, [bus.route])} labels={labels} />
      <section className="flex flex-col gap-3 border-t border-ios-separator px-6 py-4">
        {hasText(bus.nextStop) ? (
          <div className="flex flex-col gap-0.5">
            <Text as="h3" className="text-ios-footnote text-ios-secondary-label">
              {labels.nextStop}
            </Text>
            <Text className="text-ios-callout font-semibold text-ios-label">{bus.nextStop}</Text>
          </div>
        ) : null}
        <Text className="text-ios-caption1 text-ios-secondary-label">{labels.busPositions}</Text>
      </section>
    </div>
  );
}
