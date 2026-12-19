import { clipPolygon, polygonArea, rectangle, type Point2 } from "./geometry-builder";
import {
  avenues,
  broadwayHalfWidth,
  broadwayPoints,
  eastDrivableAvenueX,
  firstSceneryStreet,
  lastDrivableStreet,
  lastSceneryStreet,
  streetHalfWidth,
  streetZ,
  westDrivableAvenueX,
} from "./track";

export const sidewalkWidth = 3.2;
export const curbHeight = 0.22;

export interface CityBlock {
  readonly minimumX: number;
  readonly maximumX: number;
  readonly minimumZ: number;
  readonly maximumZ: number;
}

const reservedAreas: readonly CityBlock[] = [
  { minimumX: 110, maximumX: 220, minimumZ: 0, maximumZ: 100 },
  { minimumX: 150, maximumX: 220, minimumZ: 400, maximumZ: 450 },
  { minimumX: 110, maximumX: 220, minimumZ: -400, maximumZ: -350 },
  { minimumX: 233, maximumX: 275, minimumZ: -450, maximumZ: -400 },
  { minimumX: 0, maximumX: 60, minimumZ: -750, maximumZ: -700 },
  { minimumX: 140, maximumX: 220, minimumZ: -850, maximumZ: -800 },
  { minimumX: 385, maximumX: 440, minimumZ: -50, maximumZ: 0 },
  { minimumX: 290, maximumX: 375, minimumZ: -150, maximumZ: 0 },
];

export function overlapsReserved(polygon: readonly Point2[]): boolean {
  let minimumX = Number.POSITIVE_INFINITY;
  let maximumX = Number.NEGATIVE_INFINITY;
  let minimumZ = Number.POSITIVE_INFINITY;
  let maximumZ = Number.NEGATIVE_INFINITY;
  for (const [x, z] of polygon) {
    minimumX = Math.min(minimumX, x);
    maximumX = Math.max(maximumX, x);
    minimumZ = Math.min(minimumZ, z);
    maximumZ = Math.max(maximumZ, z);
  }
  return reservedAreas.some(function overlaps(area) {
    return (
      minimumX < area.maximumX &&
      maximumX > area.minimumX &&
      minimumZ < area.maximumZ &&
      maximumZ > area.minimumZ
    );
  });
}

export function listBlocks(): CityBlock[] {
  const blocks: CityBlock[] = [];
  const edges: { readonly west: number; readonly east: number }[] = [];
  const first = avenues[0];
  const last = avenues.at(-1);
  if (first === undefined || last === undefined) return blocks;
  edges.push({ west: first.x - 240, east: first.x - first.halfWidth });
  for (let index = 0; index < avenues.length - 1; index += 1) {
    const current = avenues[index];
    const next = avenues[index + 1];
    if (current === undefined || next === undefined) continue;
    edges.push({ west: current.x + current.halfWidth, east: next.x - next.halfWidth });
  }
  edges.push({ west: last.x + last.halfWidth, east: last.x + 220 });
  for (const column of edges) {
    for (let street = firstSceneryStreet - 1; street < lastSceneryStreet; street += 1) {
      const insidePark =
        street >= lastDrivableStreet &&
        column.west >= westDrivableAvenueX &&
        column.east <= eastDrivableAvenueX;
      if (insidePark) continue;
      blocks.push({
        minimumX: column.west,
        maximumX: column.east,
        minimumZ: streetZ(street + 1) + streetHalfWidth(street + 1),
        maximumZ: streetZ(street) - streetHalfWidth(street),
      });
    }
  }
  return blocks;
}

export function clipAwayBroadway(polygon: readonly Point2[], margin: number): Point2[][] {
  let pieces: Point2[][] = [[...polygon]];
  for (let index = 0; index < broadwayPoints.length - 1; index += 1) {
    const start = broadwayPoints[index];
    const end = broadwayPoints[index + 1];
    if (start === undefined || end === undefined) continue;
    const top = Math.max(start[1], end[1]);
    const bottom = Math.min(start[1], end[1]);
    const length = Math.hypot(end[0] - start[0], end[1] - start[1]);
    const normalX = -(end[1] - start[1]) / length;
    const normalZ = (end[0] - start[0]) / length;
    const offset = start[0] * normalX + start[1] * normalZ;
    const width = broadwayHalfWidth + margin;
    const next: Point2[][] = [];
    for (const piece of pieces) {
      const pieceBottom = Math.min(...piece.map(([, z]) => z));
      const pieceTop = Math.max(...piece.map(([, z]) => z));
      if (pieceTop <= bottom || pieceBottom >= top) {
        next.push(piece);
        continue;
      }
      for (const side of [
        clipPolygon(piece, normalX, normalZ, offset + width),
        clipPolygon(piece, -normalX, -normalZ, -offset + width),
      ]) {
        if (side.length >= 3 && polygonArea(side) > 4) next.push(side);
      }
    }
    pieces = next;
  }
  return pieces;
}

export function blockPolygons(block: CityBlock, margin: number): Point2[][] {
  return clipAwayBroadway(
    rectangle(
      block.minimumX + margin,
      block.maximumX - margin,
      block.minimumZ + margin,
      block.maximumZ - margin,
    ),
    margin,
  );
}

export function isMidtownCore(x: number, z: number): boolean {
  return Math.hypot(x - 110, (z + 150) / 1.6) < 650;
}

export function isTimesSquare(x: number, z: number): boolean {
  return x > -95 && x < 70 && z > -265 && z < 20;
}
