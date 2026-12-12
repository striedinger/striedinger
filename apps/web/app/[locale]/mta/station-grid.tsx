import type { LiveStation, MtaLabels } from "./types";

import { StationCard } from "./station-card";

interface StationGridProps {
  labels: MtaLabels;
  locale: string;
  stations: readonly LiveStation[];
}

export function StationGrid({ labels, locale, stations }: StationGridProps) {
  return (
    <div className="gap-4 px-4 lg:columns-2">
      {stations.map(function renderStation(station) {
        return (
          <div key={station.id} className="mb-4 break-inside-avoid">
            <StationCard labels={labels} locale={locale} station={station} />
          </div>
        );
      })}
    </div>
  );
}
