import { paperSizes, type PaperSizeName } from "../shared/paper-sizes";

export type ImagePageSize =
  | "fit"
  | Extract<PaperSizeName, "A3" | "A4" | "A5" | "Letter" | "Legal" | "Tabloid">;

export const imagePageSizes: readonly ImagePageSize[] = [
  "fit",
  "A4",
  "Letter",
  "A3",
  "A5",
  "Legal",
  "Tabloid",
];

export type ImagePageOrientation = "auto" | "portrait" | "landscape";

export type ImageFit = "fit" | "fill";

export interface ImagePageOptions {
  readonly fit: ImageFit;
  readonly margin: number;
  readonly orientation: ImagePageOrientation;
  readonly pageSize: ImagePageSize;
}

export interface ImagePageLayout {
  readonly clip: boolean;
  readonly height: number;
  readonly pageHeight: number;
  readonly pageWidth: number;
  readonly width: number;
  readonly x: number;
  readonly y: number;
}

export function pixelsToPoints(pixels: number) {
  return (pixels * 72) / 96;
}

export function layoutImagePage(
  imageWidth: number,
  imageHeight: number,
  { fit, margin, orientation, pageSize }: ImagePageOptions,
): ImagePageLayout {
  if (pageSize === "fit") {
    return {
      clip: false,
      height: imageHeight,
      pageHeight: imageHeight + margin * 2,
      pageWidth: imageWidth + margin * 2,
      width: imageWidth,
      x: margin,
      y: margin,
    };
  }
  const paper = paperSizes.find(function matchesName(size) {
    return size.name === pageSize;
  });
  const shortSide = paper?.width ?? 595.28;
  const longSide = paper?.height ?? 841.89;
  const isLandscape =
    orientation === "landscape" || (orientation === "auto" && imageWidth > imageHeight);
  const pageWidth = isLandscape ? longSide : shortSide;
  const pageHeight = isLandscape ? shortSide : longSide;
  const areaWidth = Math.max(1, pageWidth - margin * 2);
  const areaHeight = Math.max(1, pageHeight - margin * 2);
  const scales = [areaWidth / imageWidth, areaHeight / imageHeight];
  const scale = fit === "fill" ? Math.max(...scales) : Math.min(...scales);
  const width = imageWidth * scale;
  const height = imageHeight * scale;
  return {
    clip: fit === "fill",
    height,
    pageHeight,
    pageWidth,
    width,
    x: (pageWidth - width) / 2,
    y: (pageHeight - height) / 2,
  };
}
