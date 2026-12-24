import type { Map as MapLibreMap } from "maplibre-gl";

import type { SimulatedTrain } from "./train-simulator";
import type { LineGeometry, MapFeatureCollection } from "./types";

import { getRouteColor } from "../route-colors";
import { toCoordinate } from "./local-space";
import { getTrainShape, placeOnTrack, type TrainScale } from "./train-placement";

const firstCarFlag = 1;
const lastCarFlag = 2;
const selectedFlag = 4;

function readColorChannels(color: string): readonly [number, number, number] {
  const value = Number.parseInt(color.slice(1), 16);
  return [
    Math.floor(value / 65_536) / 255,
    (Math.floor(value / 256) % 256) / 255,
    (value % 256) / 255,
  ];
}

export function findVisibleTrains<MapType extends MapLibreMap>(
  map: Readonly<MapType>,
  trains: Iterable<SimulatedTrain>,
  scale: TrainScale,
): SimulatedTrain[] {
  const bounds = map.getBounds();
  const margin = Math.max(400, scale.widthMeters * 12) / 80_000;
  const west = bounds.getWest() - margin;
  const east = bounds.getEast() + margin;
  const south = bounds.getSouth() - margin;
  const north = bounds.getNorth() + margin;
  return [...trains].filter(function isVisible(train) {
    const point = placeOnTrack(train, 0, scale);
    if (!point) return false;
    const [longitude, latitude] = toCoordinate(point);
    return longitude > west && longitude < east && latitude > south && latitude < north;
  });
}

export function createCarInstances(
  trains: readonly SimulatedTrain[],
  scale: TrainScale,
  selectedTrainId: string | null,
): Float32Array<ArrayBuffer> {
  const values: number[] = [];
  for (const train of trains) {
    const { route, id } = train.train;
    const shape = getTrainShape(route, scale);
    const color = readColorChannels(getRouteColor(route));
    for (let car = 0; car < shape.carCount; car += 1) {
      const front = shape.lengthMeters / 2 - car * shape.carPitchMeters;
      const lead = placeOnTrack(train, front - shape.carMeters * 0.15, scale);
      const rear = placeOnTrack(train, front - shape.carMeters * 0.85, scale);
      if (!lead || !rear) continue;
      const deltaX = lead[0] - rear[0];
      const deltaY = lead[1] - rear[1];
      const length = Math.hypot(deltaX, deltaY) || 1;
      values.push(
        (lead[0] + rear[0]) / 2,
        (lead[1] + rear[1]) / 2,
        deltaX / length,
        deltaY / length,
        ...color,
        (car === 0 ? firstCarFlag : 0) +
          (car === shape.carCount - 1 ? lastCarFlag : 0) +
          (id === selectedTrainId ? selectedFlag : 0),
      );
    }
  }
  return new Float32Array(values);
}

export function createTrainHitAreas(
  trains: readonly SimulatedTrain[],
  scale: TrainScale,
): MapFeatureCollection<LineGeometry, { id: string }> {
  return {
    type: "FeatureCollection",
    features: trains.map(function toFeature(train) {
      const reach = getTrainShape(train.train.route, scale).lengthMeters / 2;
      return {
        type: "Feature" as const,
        geometry: {
          type: "LineString" as const,
          coordinates: [-1, -0.5, 0, 0.5, 1].flatMap(function toPathCoordinate(fraction) {
            const point = placeOnTrack(train, reach * fraction, scale);
            return point ? [toCoordinate(point)] : [];
          }),
        },
        properties: { id: train.train.id },
      };
    }),
  };
}
