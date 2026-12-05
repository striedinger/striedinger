export const rotations = [0, 90, 180, 270] as const;
type Rotation = (typeof rotations)[number];

export const cropRatios = [
  "original",
  "1:1",
  "4:5",
  "3:2",
  "4:3",
  "16:9",
  "9:16",
  "custom",
] as const;
export type CropRatio = (typeof cropRatios)[number];

/** `crop` cuts the image to the ratio, `pad` extends the canvas around it. */
export type RatioFit = "crop" | "pad";

export const anchors = [
  "top-left",
  "top",
  "top-right",
  "left",
  "center",
  "right",
  "bottom-left",
  "bottom",
  "bottom-right",
] as const;
export type Anchor = (typeof anchors)[number];

export interface TransformOptions {
  anchor: Anchor;
  /** A frame of this many pixels around the result. */
  border: number;
  customRatioHeight: number;
  customRatioWidth: number;
  flipHorizontal: boolean;
  flipVertical: boolean;
  ratio: CropRatio;
  ratioFit: RatioFit;
  rotation: Rotation;
}

interface Rectangle {
  height: number;
  width: number;
  x: number;
  y: number;
}

interface TransformPlan {
  height: number;
  /** The image after rotation, before cropping or padding. */
  oriented: { height: number; width: number };
  /** The part of the oriented image to draw. */
  source: Rectangle;
  target: Rectangle;
  width: number;
}

/** The width-to-height ratio to crop or pad to, or `null` to keep the image's own. */
export function resolveRatio(options: TransformOptions) {
  if (options.ratio === "original") return null;
  if (options.ratio === "custom") {
    const { customRatioHeight, customRatioWidth } = options;
    return customRatioWidth > 0 && customRatioHeight > 0
      ? customRatioWidth / customRatioHeight
      : null;
  }
  const [width = 1, height = 1] = options.ratio.split(":").map(Number);
  return width / height;
}

function getAnchorFractions(anchor: Anchor) {
  const horizontal = anchor.endsWith("left") ? 0 : anchor.endsWith("right") ? 1 : 0.5;
  const vertical = anchor.startsWith("top") ? 0 : anchor.startsWith("bottom") ? 1 : 0.5;
  return { horizontal, vertical };
}

/**
 * Works out the output of rotating, flipping, cropping or padding to a ratio, and framing one
 * image. `scale` sizes the frame for a downscaled preview of the same image.
 */
export function planTransform(
  width: number,
  height: number,
  options: TransformOptions,
  scale = 1,
): TransformPlan {
  const isSideways = options.rotation === 90 || options.rotation === 270;
  const oriented = isSideways ? { width: height, height: width } : { width, height };
  const border = Math.max(0, Math.round(options.border * scale));
  const ratio = resolveRatio(options);
  const { horizontal, vertical } = getAnchorFractions(options.anchor);
  const fullSource = { x: 0, y: 0, width: oriented.width, height: oriented.height };

  if (ratio === null) {
    return {
      height: oriented.height + border * 2,
      oriented,
      source: fullSource,
      target: { x: border, y: border, width: oriented.width, height: oriented.height },
      width: oriented.width + border * 2,
    };
  }

  const isWider = oriented.width / oriented.height > ratio;
  if (options.ratioFit === "crop") {
    const cropWidth = isWider ? Math.max(1, Math.round(oriented.height * ratio)) : oriented.width;
    const cropHeight = isWider ? oriented.height : Math.max(1, Math.round(oriented.width / ratio));
    return {
      height: cropHeight + border * 2,
      oriented,
      source: {
        x: Math.round((oriented.width - cropWidth) * horizontal),
        y: Math.round((oriented.height - cropHeight) * vertical),
        width: cropWidth,
        height: cropHeight,
      },
      target: { x: border, y: border, width: cropWidth, height: cropHeight },
      width: cropWidth + border * 2,
    };
  }

  const innerWidth = isWider ? oriented.width : Math.round(oriented.height * ratio);
  const innerHeight = isWider ? Math.round(oriented.width / ratio) : oriented.height;
  return {
    height: innerHeight + border * 2,
    oriented,
    source: fullSource,
    target: {
      x: border + Math.round((innerWidth - oriented.width) * horizontal),
      y: border + Math.round((innerHeight - oriented.height) * vertical),
      width: oriented.width,
      height: oriented.height,
    },
    width: innerWidth + border * 2,
  };
}
