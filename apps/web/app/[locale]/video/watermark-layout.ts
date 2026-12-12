import type { WatermarkMotion, WatermarkSize } from "./types";

export type WatermarkCorner = "top-left" | "top-right" | "bottom-left" | "bottom-right";

const hopOrder: readonly WatermarkCorner[] = [
  "top-left",
  "bottom-right",
  "top-right",
  "bottom-left",
];
const watermarkHopSeconds = 4;
const fadeSeconds = 0.3;

export const watermarkHeightFractions: Record<WatermarkSize, number> = {
  large: 0.1,
  medium: 0.07,
  small: 0.05,
};
export const watermarkMarginFraction = 0.04;
export const watermarkBottomFraction = 0.16;
export const watermarkTextFraction = 0.62;
export const watermarkGapFraction = 0.25;

export function placeWatermark(clipTime: number, motion: WatermarkMotion) {
  if (motion === "fixed") return { corner: "bottom-right" as WatermarkCorner, visibility: 1 };
  const time = Math.max(0, clipTime);
  const stop = Math.floor(time / watermarkHopSeconds);
  const intoStop = time - stop * watermarkHopSeconds;
  const fadeIn = stop === 0 ? 1 : intoStop / fadeSeconds;
  const fadeOut = (watermarkHopSeconds - intoStop) / fadeSeconds;
  return {
    corner: hopOrder[stop % hopOrder.length] ?? "top-left",
    visibility: Math.max(0, Math.min(1, fadeIn, fadeOut)),
  };
}

export function positionWatermark(
  corner: WatermarkCorner,
  frame: { readonly height: number; readonly width: number },
  mark: { readonly height: number; readonly width: number },
) {
  const margin = Math.min(frame.width, frame.height) * watermarkMarginFraction;
  const isLeft = corner.endsWith("left");
  const isTop = corner.startsWith("top");
  return {
    x: isLeft ? margin : frame.width - margin - mark.width,
    y: isTop ? margin : frame.height * (1 - watermarkBottomFraction) - mark.height,
  };
}
