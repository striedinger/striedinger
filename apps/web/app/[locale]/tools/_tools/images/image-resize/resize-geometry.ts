export const resizeModes = ["pixels", "percent", "longest", "fit"] as const;
export type ResizeMode = (typeof resizeModes)[number];

export const fitModes = ["inside", "contain", "cover"] as const;
export type FitMode = (typeof fitModes)[number];

export interface ResizeOptions {
  readonly allowUpscale: boolean;
  readonly fit: FitMode;
  readonly height: number;
  readonly lockedSide: "height" | "width";
  readonly lockAspect: boolean;
  readonly longestSide: number;
  readonly mode: ResizeMode;
  readonly percent: number;
  readonly width: number;
}

interface Rectangle {
  readonly height: number;
  readonly width: number;
  readonly x: number;
  readonly y: number;
}

interface ResizePlan {
  readonly height: number;
  readonly source: Rectangle;
  readonly target: Rectangle;
  readonly width: number;
}

function isPositive(value: number) {
  return Number.isFinite(value) && value > 0;
}

function toPixels(value: number) {
  return Math.max(1, Math.round(value));
}

function scalePlan(sourceWidth: number, sourceHeight: number, scale: number): ResizePlan {
  const width = toPixels(sourceWidth * scale);
  const height = toPixels(sourceHeight * scale);
  return {
    height,
    source: { x: 0, y: 0, width: sourceWidth, height: sourceHeight },
    target: { x: 0, y: 0, width, height },
    width,
  };
}

export function planResize(
  sourceWidth: number,
  sourceHeight: number,
  options: ResizeOptions,
): ResizePlan {
  function capScale(scale: number) {
    return options.allowUpscale ? scale : Math.min(1, scale);
  }
  switch (options.mode) {
    case "percent":
      return scalePlan(
        sourceWidth,
        sourceHeight,
        capScale(isPositive(options.percent) ? options.percent / 100 : 1),
      );
    case "longest":
      return scalePlan(
        sourceWidth,
        sourceHeight,
        capScale(
          isPositive(options.longestSide)
            ? options.longestSide / Math.max(sourceWidth, sourceHeight)
            : 1,
        ),
      );
    case "pixels":
      return planPixels(sourceWidth, sourceHeight, options, capScale);
    case "fit":
      return planFit(sourceWidth, sourceHeight, options, capScale);
    default:
      throw new RangeError("Unexpected mode");
  }
}

function planPixels(
  sourceWidth: number,
  sourceHeight: number,
  options: ResizeOptions,
  capScale: (scale: number) => number,
) {
  const hasWidth = isPositive(options.width);
  const hasHeight = isPositive(options.height);
  if (options.lockAspect) {
    const useWidth = hasWidth && (options.lockedSide === "width" || !hasHeight);
    const scale = useWidth
      ? options.width / sourceWidth
      : hasHeight
        ? options.height / sourceHeight
        : 1;
    return scalePlan(sourceWidth, sourceHeight, capScale(scale));
  }
  let width = hasWidth ? options.width : sourceWidth;
  let height = hasHeight ? options.height : sourceHeight;
  if (!options.allowUpscale) {
    width = Math.min(width, sourceWidth);
    height = Math.min(height, sourceHeight);
  }
  const outputWidth = toPixels(width);
  const outputHeight = toPixels(height);
  return {
    height: outputHeight,
    source: { x: 0, y: 0, width: sourceWidth, height: sourceHeight },
    target: { x: 0, y: 0, width: outputWidth, height: outputHeight },
    width: outputWidth,
  };
}

function planFit(
  sourceWidth: number,
  sourceHeight: number,
  options: ResizeOptions,
  capScale: (scale: number) => number,
): ResizePlan {
  const boxWidth = isPositive(options.width) ? options.width : sourceWidth;
  const boxHeight = isPositive(options.height) ? options.height : sourceHeight;
  if (options.fit === "cover") {
    const scale = capScale(Math.max(boxWidth / sourceWidth, boxHeight / sourceHeight));
    const width = toPixels(Math.min(boxWidth, sourceWidth * scale));
    const height = toPixels(Math.min(boxHeight, sourceHeight * scale));
    const cropWidth = Math.min(sourceWidth, width / scale);
    const cropHeight = Math.min(sourceHeight, height / scale);
    return {
      height,
      source: {
        x: (sourceWidth - cropWidth) / 2,
        y: (sourceHeight - cropHeight) / 2,
        width: cropWidth,
        height: cropHeight,
      },
      target: { x: 0, y: 0, width, height },
      width,
    };
  }
  const scale = capScale(Math.min(boxWidth / sourceWidth, boxHeight / sourceHeight));
  if (options.fit === "inside") return scalePlan(sourceWidth, sourceHeight, scale);
  const width = toPixels(boxWidth);
  const height = toPixels(boxHeight);
  const drawWidth = Math.min(width, toPixels(sourceWidth * scale));
  const drawHeight = Math.min(height, toPixels(sourceHeight * scale));
  return {
    height,
    source: { x: 0, y: 0, width: sourceWidth, height: sourceHeight },
    target: {
      x: Math.round((width - drawWidth) / 2),
      y: Math.round((height - drawHeight) / 2),
      width: drawWidth,
      height: drawHeight,
    },
    width,
  };
}
