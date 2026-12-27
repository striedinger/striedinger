import type { BusStop, LiveBus, LiveFerry, LiveTrain, MapStation, SubwayMapLabels } from "./types";

import { hasText } from "../../../../lib/values";
import { stationById } from "./subway-map-data";

interface ShownPlace {
  readonly stop: BusStop | undefined;
  readonly tripTitle: string | null;
  readonly station: MapStation | undefined;
  readonly train: LiveTrain | undefined;
  readonly bus: LiveBus | undefined;
  readonly ferry: LiveFerry | undefined;
}

export function getShareTitle(
  { stop, tripTitle, station, train, bus, ferry }: ShownPlace,
  labels: SubwayMapLabels,
): string | null {
  if (station ?? stop) return (station ?? stop)?.name ?? null;
  if (tripTitle !== null) return tripTitle;
  const name = train
    ? `${labels.line} ${train.route}`
    : bus
      ? `${labels.bus} ${bus.route}`
      : ferry?.name;
  if (name === undefined) return null;
  const destination = train
    ? stationById.get(train.destination)?.name
    : (bus?.headsign ?? ferry?.destination);
  return hasText(destination) ? `${name} · ${labels.toward} ${destination}` : name;
}
