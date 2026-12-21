import type * as React from "react";

import { MapIcon } from "@workspace/icons/map-icon";
import { Text } from "@workspace/ui/components/text";
import { cn } from "@workspace/ui/lib/utils";
import Link from "next/link";

import type { InitialMtaState, LiveStation, MtaLabels } from "./types";

import { iosGlassClassName } from "../../../components/ios/ios-glass";
import { hasText } from "../../../lib/values";
import { MtaLocationControls } from "./mta-location-controls";
import { MtaNavigationFrame } from "./mta-navigation-frame";
import { MtaNavigationProvider } from "./mta-navigation-provider";
import { MtaRefreshControls } from "./mta-refresh-controls";
import { StationGrid } from "./station-grid";
import { TrainFilter } from "./train-filter";

const subwayRoutes = [
  "1",
  "2",
  "3",
  "4",
  "5",
  "6",
  "7",
  "A",
  "C",
  "E",
  "B",
  "D",
  "F",
  "M",
  "G",
  "J",
  "Z",
  "L",
  "N",
  "Q",
  "R",
  "W",
  "S",
] as const;

interface MtaDashboardProps {
  readonly initialState: InitialMtaState;
  readonly initialStations: readonly LiveStation[];
  readonly initialSearchFailed: boolean;
  readonly initialUpdatedAt: string;
  readonly labels: MtaLabels;
  readonly locale: string;
}

export function MtaDashboard<Props extends MtaDashboardProps>({
  initialState,
  initialStations,
  initialSearchFailed,
  initialUpdatedAt,
  labels,
  locale,
}: Readonly<Props>): React.JSX.Element {
  const { coordinates, locationName, selectedRoute } = initialState;
  const displayedStations = initialStations.flatMap(function filterStation<
    StationType extends LiveStation,
  >(station: Readonly<StationType>) {
    if (hasText(selectedRoute) && !station.routes.includes(selectedRoute)) return [];
    const arrivals = hasText(selectedRoute)
      ? station.arrivals
          .filter(function matchesSelectedRoute(arrival) {
            return arrival.route === selectedRoute;
          })
          .slice(0, 16)
      : station.arrivals.slice(0, 8);
    return [{ ...station, arrivals }];
  });

  return (
    <MtaNavigationProvider>
      <MtaNavigationFrame>
        <section aria-labelledby="nearby-heading" className="flex flex-col gap-4">
          <div className="flex items-end justify-between gap-3 px-4">
            <div className="flex min-w-0 flex-col">
              <Text
                as="h2"
                id="nearby-heading"
                className="text-ios-footnote font-semibold text-ios-secondary-label uppercase"
              >
                {labels.nearbyStops}
              </Text>
              <Text numberOfLines={1} className="text-ios-title3 font-semibold text-ios-label">
                {locationName}
              </Text>
            </div>
            <div className="flex shrink-0 items-center gap-2">
              <MtaRefreshControls
                initialUpdatedAt={initialUpdatedAt}
                labels={labels}
                locale={locale}
              />
              <Link
                href="/mta/map"
                aria-label={labels.liveMap}
                className={cn(
                  "inline-flex size-11 items-center justify-center rounded-full text-ios-tint outline-none focus-visible:ring-2 focus-visible:ring-ios-tint/60 active:scale-[0.92] motion-safe:transition-transform [&_svg]:size-5.25",
                  iosGlassClassName,
                )}
              >
                <MapIcon />
              </Link>
            </div>
          </div>
          <TrainFilter
            coordinates={coordinates}
            labels={labels}
            locationName={locationName}
            routes={subwayRoutes}
            selectedRoute={selectedRoute}
          />
          {initialStations.length === 0 ? (
            <Text
              role="alert"
              className="mx-4 rounded-ios-lg bg-ios-grouped-cell px-4 py-3 text-ios-subheadline text-ios-red"
            >
              {labels.arrivalError}
            </Text>
          ) : null}
          <StationGrid labels={labels} locale={locale} stations={displayedStations} />
          <Text className="px-8 text-ios-caption1 text-ios-secondary-label">
            {labels.attribution}
          </Text>
        </section>
        <MtaLocationControls initialSearchFailed={initialSearchFailed} labels={labels} />
      </MtaNavigationFrame>
    </MtaNavigationProvider>
  );
}
