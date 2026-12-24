export type LocalPoint = readonly [eastMeters: number, southMeters: number];

const originLongitude = -73.955;
const originLatitude = 40.728;

export const mercatorPerMeter = 1 / (40_075_016.686 * Math.cos((originLatitude * Math.PI) / 180));

function toMercatorX(longitude: number): number {
  return (180 + longitude) / 360;
}

function toMercatorY(latitude: number): number {
  return (
    (180 - (180 / Math.PI) * Math.log(Math.tan(Math.PI / 4 + (latitude * Math.PI) / 360))) / 360
  );
}

export const mercatorOrigin = [toMercatorX(originLongitude), toMercatorY(originLatitude)] as const;

export function toLocalPoint(coordinate: readonly [number, number]): LocalPoint {
  return [
    (toMercatorX(coordinate[0]) - mercatorOrigin[0]) / mercatorPerMeter,
    (toMercatorY(coordinate[1]) - mercatorOrigin[1]) / mercatorPerMeter,
  ];
}

export function toCoordinate(point: LocalPoint): [number, number] {
  const x = mercatorOrigin[0] + point[0] * mercatorPerMeter;
  const y = mercatorOrigin[1] + point[1] * mercatorPerMeter;
  return [
    x * 360 - 180,
    (360 / Math.PI) * Math.atan(Math.exp(((180 - y * 360) * Math.PI) / 180)) - 90,
  ];
}

export interface LocalBounds {
  readonly west: number;
  readonly east: number;
  readonly north: number;
  readonly south: number;
}

export function containsPoint(bounds: LocalBounds, point: LocalPoint): boolean {
  return (
    point[0] > bounds.west &&
    point[0] < bounds.east &&
    point[1] > bounds.north &&
    point[1] < bounds.south
  );
}
