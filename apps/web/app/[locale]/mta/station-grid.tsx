import type * as React from "react";

import type { LiveStation, MtaLabels } from "./types";

import { StationCard } from "./station-card";

interface StationGridProps {
  readonly labels: MtaLabels;
  readonly locale: string;
  readonly stations: readonly LiveStation[];
}

export function StationGrid<Props extends StationGridProps>({
  labels,
  locale,
  stations,
}: Readonly<Props>): React.JSX.Element {
  return (
    <div className="gap-4 px-4 lg:columns-2">
      {stations.map(function renderStation<StationType extends LiveStation>(
        station: Readonly<StationType>,
      ) {
        return (
          <div key={station.id} className="mb-4 break-inside-avoid">
            <StationCard labels={labels} locale={locale} station={station} />
          </div>
        );
      })}
    </div>
  );
}
