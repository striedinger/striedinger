import type { SimulatedBus } from "./bus-simulator";
import type { LocalPoint } from "./local-space";

import { sampleLocalPath } from "./local-path";
import { interpolateZoom } from "./train-placement";

export interface BusScale {
  readonly width: number;
  readonly widthMeters: number;
  readonly aspect: number;
  readonly metersPerPixel: number;
  readonly isDetailed: boolean;
}

export interface PlacedBus {
  readonly id: string;
  readonly route: string;
  readonly color: string;
  readonly center: LocalPoint;
  readonly forward: LocalPoint;
}

export const smallestBusZoom = 13.5;

const detailedBusZoom = 15.4;
const laneOffset = 0.62;
const turnReachMeters = 5;
const widthStops = [
  [13.5, 4],
  [15, 6.5],
  [16, 10],
  [17, 13],
  [18, 17],
  [19, 24],
] as const;
const aspectStops = [
  [15, 3],
  [17, 3.6],
  [19, 4.4],
] as const;

export function getBusScale(zoom: number, metersPerPixel: number): BusScale {
  const width = interpolateZoom(widthStops, zoom);
  return {
    width,
    widthMeters: width * metersPerPixel,
    aspect: interpolateZoom(aspectStops, zoom),
    metersPerPixel,
    isDetailed: zoom >= detailedBusZoom,
  };
}

export function placeBus(simulated: SimulatedBus, distance: number, scale: BusScale): PlacedBus {
  const { bus, path } = simulated;
  const reach = Math.max(turnReachMeters, scale.widthMeters * 0.8);
  const front = sampleLocalPath(path, distance + reach);
  const back = sampleLocalPath(path, Math.min(distance, path.length) - reach);
  const middle = sampleLocalPath(path, distance);
  const deltaX = front[0] - back[0];
  const deltaY = front[1] - back[1];
  const length = Math.hypot(deltaX, deltaY) || 1;
  const forward: LocalPoint = [deltaX / length, deltaY / length];
  const shift = laneOffset * scale.widthMeters;
  return {
    id: bus.id,
    route: bus.route,
    color: bus.color,
    center: [middle[0] - forward[1] * shift, middle[1] + forward[0] * shift],
    forward,
  };
}
