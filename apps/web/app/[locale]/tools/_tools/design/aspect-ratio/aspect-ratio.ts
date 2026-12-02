import { roundTo } from "../shared/color";

/** A width-to-height ratio in its lowest whole-number terms. */
export interface Ratio {
  height: number;
  width: number;
}

export type Orientation = "landscape" | "portrait" | "square";

/** Ratios people reach for in video, photography, screens, and social media. */
export const commonRatios = [
  { width: 1, height: 1 },
  { width: 4, height: 3 },
  { width: 3, height: 2 },
  { width: 16, height: 10 },
  { width: 16, height: 9 },
  { width: 21, height: 9 },
  { width: 32, height: 9 },
  { width: 5, height: 4 },
  { width: 4, height: 5 },
  { width: 2, height: 3 },
  { width: 3, height: 4 },
  { width: 9, height: 16 },
] as const satisfies readonly Ratio[];

/** Screen and video resolutions with their industry names. */
export const commonResolutions = [
  { name: "VGA", width: 640, height: 480 },
  { name: "SVGA", width: 800, height: 600 },
  { name: "XGA", width: 1024, height: 768 },
  { name: "HD 720p", width: 1280, height: 720 },
  { name: "WXGA", width: 1366, height: 768 },
  { name: "HD+", width: 1600, height: 900 },
  { name: "Full HD 1080p", width: 1920, height: 1080 },
  { name: "WUXGA", width: 1920, height: 1200 },
  { name: "QHD 1440p", width: 2560, height: 1440 },
  { name: "WQXGA", width: 2560, height: 1600 },
  { name: "UWQHD", width: 3440, height: 1440 },
  { name: "4K UHD", width: 3840, height: 2160 },
  { name: "DCI 4K", width: 4096, height: 2160 },
  { name: "5K", width: 5120, height: 2880 },
  { name: "8K UHD", width: 7680, height: 4320 },
] as const;

const maximumDecimals = 4;

function greatestCommonDivisor(first: number, second: number): number {
  let larger = Math.abs(first);
  let smaller = Math.abs(second);
  while (smaller !== 0) {
    [larger, smaller] = [smaller, larger % smaller];
  }
  return larger;
}

function countDecimals(value: number) {
  const [, fraction = ""] = String(roundTo(value, maximumDecimals)).split(".");
  return fraction.length;
}

/** Whether both sides are finite and positive, so a ratio exists. */
export function isValidSize(width: number, height: number) {
  return Number.isFinite(width) && Number.isFinite(height) && width > 0 && height > 0;
}

/** Reduces a size, including decimal sizes such as 2.39 × 1, to its lowest whole-number ratio. */
export function simplifyRatio(width: number, height: number): Ratio {
  const scale = 10 ** Math.max(countDecimals(width), countDecimals(height));
  const wholeWidth = Math.round(width * scale);
  const wholeHeight = Math.round(height * scale);
  const divisor = greatestCommonDivisor(wholeWidth, wholeHeight) || 1;
  return { width: wholeWidth / divisor, height: wholeHeight / divisor };
}

export function formatRatio(ratio: Ratio) {
  return `${String(ratio.width)}:${String(ratio.height)}`;
}

/** Width divided by height, rounded to four decimals, such as 1.7778 for 16:9. */
export function getDecimalRatio(width: number, height: number) {
  return roundTo(width / height, maximumDecimals);
}

export function getOrientation(width: number, height: number): Orientation {
  if (width === height) {
    return "square";
  }
  return width > height ? "landscape" : "portrait";
}

/**
 * The common ratio closest to a size, when it is within 2%, such as 16:9 for 1366 × 768.
 * Exact matches are included.
 */
export function findNearestCommonRatio(width: number, height: number): Ratio | undefined {
  const target = width / height;
  let nearest: Ratio | undefined;
  let nearestError = 0.02;
  for (const ratio of commonRatios) {
    const error = Math.abs(ratio.width / ratio.height / target - 1);
    if (error <= nearestError) {
      nearest = ratio;
      nearestError = error;
    }
  }
  return nearest;
}

/** The height that keeps a ratio at a new width, rounded to whole pixels. */
export function scaleToWidth(ratio: Ratio, width: number) {
  return { width, height: Math.round((width * ratio.height) / ratio.width) };
}

/** The width that keeps a ratio at a new height, rounded to whole pixels. */
export function scaleToHeight(ratio: Ratio, height: number) {
  return { width: Math.round((height * ratio.width) / ratio.height), height };
}

/** Millions of pixels, to two decimals. */
export function getMegapixels(width: number, height: number) {
  return roundTo((width * height) / 1_000_000, 2);
}

/** Pixel density and physical size of a screen from its resolution and diagonal in inches. */
export function getScreenDensity(width: number, height: number, diagonalInches: number) {
  const diagonalPixels = Math.hypot(width, height);
  const pixelsPerInch = diagonalPixels / diagonalInches;
  const widthInches = width / pixelsPerInch;
  const heightInches = height / pixelsPerInch;
  return {
    dotPitchMillimeters: 25.4 / pixelsPerInch,
    heightInches,
    pixelsPerInch,
    widthInches,
  };
}
