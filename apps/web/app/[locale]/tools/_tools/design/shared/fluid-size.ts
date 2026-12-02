import { roundTo } from "./color";

export type FluidUnit = "rem" | "px";

export interface FluidSizeInput {
  maxSize: number;
  maxViewport: number;
  minSize: number;
  minViewport: number;
  /** The root font size in px that rem values are relative to. */
  rootSize: number;
  unit: FluidUnit;
}

/**
 * The linear function between two sizes at two viewport widths, all in px: the size grows by
 * `slope` px per px of viewport and is `intercept` px at a zero-width viewport.
 */
export function getFluidLine({ maxSize, maxViewport, minSize, minViewport }: FluidSizeInput) {
  const span = maxViewport - minViewport;
  const slope = span === 0 ? 0 : (maxSize - minSize) / span;
  return { slope, intercept: minSize - slope * minViewport };
}

function formatLength(px: number, input: FluidSizeInput) {
  const value = input.unit === "rem" ? px / input.rootSize : px;
  return `${String(roundTo(value, 4))}${input.unit}`;
}

/** `clamp(min, intercept + slope vw, max)`, with the bounds in order even when the size shrinks. */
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

/** The computed size in px at a viewport width, as the browser resolves the clamp. */
export function getFluidSizeAt(input: FluidSizeInput, viewport: number) {
  const { slope, intercept } = getFluidLine(input);
  const lower = Math.min(input.minSize, input.maxSize);
  const upper = Math.max(input.minSize, input.maxSize);
  return Math.min(upper, Math.max(lower, intercept + slope * viewport));
}
