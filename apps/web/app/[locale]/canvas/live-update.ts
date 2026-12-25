import { isRecord } from "../../../lib/values";
import {
  type PointList,
  type StrokeStyle,
  decodePoints,
  encodePoints,
  parseEncodedPoints,
  parseStrokeStyle,
} from "./shared-stroke";

export interface BoardPosition {
  readonly x: number;
  readonly y: number;
}

export interface LiveStroke {
  readonly key: number;
  readonly points: PointList;
  readonly style: StrokeStyle;
}

export interface LiveUpdate {
  readonly position: BoardPosition | null;
  readonly stroke: LiveStroke | null;
}

export function encodeLiveUpdate<InputProps extends LiveUpdate>({
  position,
  stroke,
}: Readonly<InputProps>) {
  return {
    position: position && encodePoints([[position.x, position.y, 0]]),
    stroke: stroke && {
      key: stroke.key,
      points: encodePoints(stroke.points),
      style: { ...stroke.style },
    },
  };
}

function parseLiveStroke(value: unknown): LiveStroke | null {
  if (!isRecord(value)) return null;
  const key = value["key"];
  const points = parseEncodedPoints(value["points"]);
  const style = parseStrokeStyle(value["style"]);
  if (typeof key !== "number" || !points || !style) return null;
  return { key, points: decodePoints(points), style };
}

export function parseLiveUpdate(value: unknown): LiveUpdate | undefined {
  if (!isRecord(value)) return undefined;
  const encodedPosition = parseEncodedPoints(value["position"]);
  const [point] = encodedPosition ? decodePoints(encodedPosition) : [];
  return {
    position: point ? { x: point[0], y: point[1] } : null,
    stroke: parseLiveStroke(value["stroke"]),
  };
}
