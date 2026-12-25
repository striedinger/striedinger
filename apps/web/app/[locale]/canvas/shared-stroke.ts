import type { PenId, Point, Stroke } from "drawesome";

import { isOneOf, isRecord } from "../../../lib/values";

export const boardSize = { h: 1_200, w: 1_920 } as const;
export const maximumOperationsPerBatch = 20;

const maximumPoints = 2_000;
const maximumOverflow = 200;
const maximumSize = 120;
const coordinateScale = 10;
const pressureScale = 100;
const defaultPressure = 0.5;
const strokeIdPattern = /^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/u;
const colorPattern = /^#(?:[\da-f]{3}|[\da-f]{6})$/iu;

const penIds = [
  "pencil",
  "pen",
  "fineliner",
  "marker",
  "highlighter",
  "brush",
  "fountain",
] as const satisfies readonly PenId[];
const strokeTools = [...penIds, "eraser"] as const;

export interface StrokeStyle {
  readonly color: string;
  readonly opacity: number;
  readonly size: number;
  readonly tool: PenId | "eraser";
}

export interface SharedStroke extends StrokeStyle {
  readonly id: string;
  readonly order: number;
  readonly points: readonly number[];
  readonly pressures?: readonly number[];
}

export type PointList = ReadonlyArray<Readonly<Point>>;

export type CanvasOperation =
  | { readonly stroke: SharedStroke; readonly type: "add" }
  | { readonly id: string; readonly type: "remove" };

export interface CanvasSnapshot {
  readonly now: number;
  readonly operations: readonly CanvasOperation[];
}

export function copyPoints(points: PointList): Point[] {
  return points.map(function copyPoint([x, y, pressure]) {
    return [x, y, pressure];
  });
}

function clampToBoard(value: number, limit: number) {
  return Math.min(limit + maximumOverflow, Math.max(-maximumOverflow, value));
}

export function encodePoints(points: PointList): number[] {
  const encoded: number[] = [];
  let previousX = 0;
  let previousY = 0;
  for (const [x, y] of points) {
    const nextX = Math.round(clampToBoard(x, boardSize.w) * coordinateScale);
    const nextY = Math.round(clampToBoard(y, boardSize.h) * coordinateScale);
    encoded.push(nextX - previousX, nextY - previousY);
    previousX = nextX;
    previousY = nextY;
  }
  return encoded;
}

export function decodePoints(
  encoded: readonly number[],
  pressures: readonly number[] = [],
): Point[] {
  const points: Point[] = [];
  let x = 0;
  let y = 0;
  for (let index = 0; index < encoded.length; index += 2) {
    x += encoded[index] ?? 0;
    y += encoded[index + 1] ?? 0;
    const pressure = pressures[index / 2];
    points.push([
      x / coordinateScale,
      y / coordinateScale,
      pressure === undefined ? defaultPressure : pressure / pressureScale,
    ]);
  }
  return points;
}

function thinPoints(points: PointList): PointList {
  if (points.length <= maximumPoints) return points;
  const step = (points.length - 1) / (maximumPoints - 1);
  return Array.from({ length: maximumPoints }).flatMap(function pickPoint(_, index) {
    const point = points[Math.round(index * step)];
    return point ? [point] : [];
  });
}

export function createSharedStroke<StrokeType extends Stroke>(
  stroke: Readonly<StrokeType>,
  order: number,
): SharedStroke {
  const points = thinPoints(stroke.points);
  const hasRealPressure = stroke.shape?.simulatePressure === false;
  return {
    color: stroke.color,
    id: crypto.randomUUID(),
    opacity: stroke.opacity,
    order,
    points: encodePoints(points),
    size: stroke.size,
    tool: stroke.erase === true ? "eraser" : stroke.pen,
    ...(hasRealPressure && {
      pressures: points.map(function encodePressure([, , pressure]) {
        return Math.round(pressure * pressureScale);
      }),
    }),
  };
}

function isNumberWithin(value: unknown, minimum: number, maximum: number): value is number {
  return typeof value === "number" && value >= minimum && value <= maximum;
}

function isIntegerList(value: unknown, maximumLength: number): value is number[] {
  return (
    Array.isArray(value) &&
    value.length <= maximumLength &&
    value.every(function isSafeInteger(entry) {
      return Number.isSafeInteger(entry);
    })
  );
}

function isWithinBoard(x: number, y: number) {
  return (
    isNumberWithin(x, -maximumOverflow, boardSize.w + maximumOverflow) &&
    isNumberWithin(y, -maximumOverflow, boardSize.h + maximumOverflow)
  );
}

export function parseEncodedPoints(value: unknown): number[] | undefined {
  if (!isIntegerList(value, maximumPoints * 2) || value.length % 2 !== 0) return undefined;
  const isOnBoard = decodePoints(value).every(function isPointOnBoard([x, y]: Readonly<Point>) {
    return isWithinBoard(x, y);
  });
  return isOnBoard ? value : undefined;
}

export function parseStrokeStyle(value: unknown): StrokeStyle | undefined {
  if (!isRecord(value)) return undefined;
  const { color, opacity, size, tool } = value;
  if (
    typeof color !== "string" ||
    !colorPattern.test(color) ||
    !isNumberWithin(opacity, 0, 1) ||
    !isNumberWithin(size, 0.1, maximumSize) ||
    typeof tool !== "string" ||
    !isOneOf(strokeTools, tool)
  ) {
    return undefined;
  }
  return { color, opacity, size, tool };
}

function parseSharedStroke(value: unknown): SharedStroke | undefined {
  const style = parseStrokeStyle(value);
  if (!style || !isRecord(value)) return undefined;
  const { id, order, pressures } = value;
  const points = parseEncodedPoints(value["points"]);
  if (
    typeof id !== "string" ||
    !strokeIdPattern.test(id) ||
    typeof order !== "number" ||
    !Number.isSafeInteger(order) ||
    order < 0 ||
    !points ||
    points.length === 0
  ) {
    return undefined;
  }
  const stroke = { ...style, id, order, points };
  if (pressures === undefined) return stroke;
  if (
    !isIntegerList(pressures, maximumPoints) ||
    pressures.length !== points.length / 2 ||
    !pressures.every(function isPressure(pressure) {
      return isNumberWithin(pressure, 0, pressureScale);
    })
  ) {
    return undefined;
  }
  return { ...stroke, pressures };
}

function parseOperation(value: unknown): CanvasOperation | undefined {
  if (!isRecord(value)) return undefined;
  if (value["type"] === "add") {
    const stroke = parseSharedStroke(value["stroke"]);
    return stroke && { stroke, type: "add" };
  }
  const id = value["id"];
  return value["type"] === "remove" && typeof id === "string" && strokeIdPattern.test(id)
    ? { id, type: "remove" }
    : undefined;
}

export function parseOperations(value: unknown): CanvasOperation[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap(function parseEntry(entry: unknown) {
    const operation = parseOperation(entry);
    return operation ? [operation] : [];
  });
}
