/** The largest canvas a browser reliably allocates: a longest side and a total pixel count. */
export interface CanvasLimits {
  maxArea: number;
  maxSide: number;
}

const desktopCanvasLimits: CanvasLimits = { maxArea: 16_384 * 8_192, maxSide: 16_384 };
const appleMobileCanvasLimits: CanvasLimits = { maxArea: 16_777_216, maxSide: 16_384 };

/** The canvas limits of the current browser, stricter on iPhone and iPad, whose Safari caps canvases at 16.7 megapixels. */
export function getCanvasLimits(): CanvasLimits {
  if (typeof navigator === "undefined") return desktopCanvasLimits;
  const isAppleMobile =
    /iPhone|iPad|iPod/.test(navigator.userAgent) ||
    (navigator.userAgent.includes("Macintosh") && navigator.maxTouchPoints > 1);
  return isAppleMobile ? appleMobileCanvasLimits : desktopCanvasLimits;
}

/** The scale, at most 1, that brings a canvas of this size within the limits. */
export function getCanvasLimitScale(width: number, height: number, limits: CanvasLimits) {
  if (width <= 0 || height <= 0) return 1;
  const sideScale = limits.maxSide / Math.max(width, height);
  const areaScale = Math.sqrt(limits.maxArea / (width * height));
  return Math.min(1, sideScale, areaScale);
}
