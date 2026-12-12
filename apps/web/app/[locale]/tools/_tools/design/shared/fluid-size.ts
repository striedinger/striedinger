import { roundTo } from "./color";

export type FluidUnit = "rem" | "px";

export interface FluidSizeInput {
  readonly maxSize: number;
  readonly maxViewport: number;
  readonly minSize: number;
  readonly minViewport: number;
  readonly rootSize: number;
  readonly unit: FluidUnit;
}

export function getFluidLine({ maxSize, maxViewport, minSize, minViewport }: FluidSizeInput) {
  const span = maxViewport - minViewport;
  const slope = span === 0 ? 0 : (maxSize - minSize) / span;
  return { slope, intercept: minSize - slope * minViewport };
}

function formatLength(px: number, input: FluidSizeInput) {
  const value = input.unit === "rem" ? px / input.rootSize : px;
  return `${String(roundTo(value, 4))}${input.unit}`;
}

export function formatFluidClamp(input: FluidSizeInput) {
  const { slope, intercept } = getFluidLine(input);
  const lower = Math.min(input.minSize, input.maxSize);
  const upper = Math.max(input.minSize, input.maxSize);
  if (slope === 0) return formatLength(input.minSize, input);
  const viewportPart = `${String(roundTo(slope * 100, 4))}vw`;
  const sign = intercept < 0 ? "-" : "+";
  const preferred =
    roundTo(intercept, 4) === 0
      ? viewportPart
      : `${formatLength(Math.abs(intercept), input)} ${sign} ${viewportPart}`;
  return `clamp(${formatLength(lower, input)}, ${preferred}, ${formatLength(upper, input)})`;
}

export function getFluidSizeAt(input: FluidSizeInput, viewport: number) {
  const { slope, intercept } = getFluidLine(input);
  const lower = Math.min(input.minSize, input.maxSize);
  const upper = Math.max(input.minSize, input.maxSize);
  return Math.min(upper, Math.max(lower, intercept + slope * viewport));
}
