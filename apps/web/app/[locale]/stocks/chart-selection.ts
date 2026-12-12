import type { StockPoint } from "./types";

export interface ChartSelection {
  readonly first: number;
  readonly second: number | null;
}

export function getPointIndex(ratio: number, pointCount: number) {
  const clampedRatio = Math.max(0, Math.min(1, ratio));
  return Math.round(clampedRatio * Math.max(pointCount - 1, 0));
}

export function createChartSelection(indices: readonly number[]): ChartSelection | null {
  const [first, second] = indices;
  if (first === undefined) return null;
  if (second === undefined) return { first, second: null };
  return { first: Math.min(first, second), second: Math.max(first, second) };
}

export function summarizeChartRange(points: readonly StockPoint[], first: number, last: number) {
  const startPoint = points[first];
  const endPoint = points[last];
  if (!startPoint || !endPoint) return null;
  const change = endPoint.close - startPoint.close;
  return {
    change,
    changePercent: startPoint.close === 0 ? 0 : (change / startPoint.close) * 100,
    endPoint,
    startPoint,
  };
}
