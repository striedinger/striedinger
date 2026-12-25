import type { SimulatedFerry } from "./ferry-simulator";
import type { LocalPoint } from "./local-space";
import type { LiveFerry } from "./types";

import { turnToward } from "./ferry-simulator";
import { interpolateZoom } from "./train-placement";

export interface PlacedFerry {
  readonly id: string;
  readonly kind: LiveFerry["kind"];
  readonly route: string;
  readonly color: string;
  readonly center: LocalPoint;
  readonly forward: LocalPoint;
  readonly widthMeters: number;
  readonly lengthMeters: number;
  readonly speed: number;
  readonly hasLabel: boolean;
}

const smallestLabelZoom = 10.6;
const widthStops = [
  [9, 4.5],
  [11, 8],
  [13, 11],
  [15, 15],
  [17, 21],
] as const;
const vessels = {
  nyc: { width: 8.5, aspect: 3.1, enlargement: 1 },
  "staten-island": { width: 21, aspect: 4.4, enlargement: 1.25 },
} as const;

export function placeFerry(
  current: SimulatedFerry,
  previous: SimulatedFerry | undefined,
  progress: number,
  zoom: number,
  metersPerPixel: number,
): PlacedFerry {
  const { ferry, position } = current;
  const start = previous ?? current;
  const heading = turnToward(
    start.heading,
    current.heading,
    Math.abs(((current.heading - start.heading + 540) % 360) - 180) * progress,
  );
  const radians = (heading * Math.PI) / 180;
  const vessel = vessels[ferry.kind];
  const widthMeters = Math.max(
    vessel.width,
    interpolateZoom(widthStops, zoom) * vessel.enlargement * metersPerPixel,
  );
  return {
    id: ferry.id,
    kind: ferry.kind,
    route: ferry.route,
    color: ferry.color,
    center: [
      start.position[0] + (position[0] - start.position[0]) * progress,
      start.position[1] + (position[1] - start.position[1]) * progress,
    ],
    forward: [Math.sin(radians), -Math.cos(radians)],
    widthMeters,
    lengthMeters: widthMeters * vessel.aspect,
    speed: current.speed,
    hasLabel: zoom >= smallestLabelZoom,
  };
}
