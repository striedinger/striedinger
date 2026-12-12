export interface CanvasLimits {
  readonly maxArea: number;
  readonly maxSide: number;
}

const desktopCanvasLimits: CanvasLimits = { maxArea: 16_384 * 8_192, maxSide: 16_384 };
const appleMobileCanvasLimits: CanvasLimits = { maxArea: 16_777_216, maxSide: 16_384 };

export function getCanvasLimits(): CanvasLimits {
  if (typeof navigator === "undefined") return desktopCanvasLimits;
  const isAppleMobile =
    /iPhone|iPad|iPod/u.test(navigator.userAgent) ||
    (navigator.userAgent.includes("Macintosh") && navigator.maxTouchPoints > 1);
  return isAppleMobile ? appleMobileCanvasLimits : desktopCanvasLimits;
}

export function getCanvasLimitScale(width: number, height: number, limits: CanvasLimits) {
  if (width <= 0 || height <= 0) return 1;
  const sideScale = limits.maxSide / Math.max(width, height);
  const areaScale = Math.sqrt(limits.maxArea / (width * height));
  return Math.min(1, sideScale, areaScale);
}
