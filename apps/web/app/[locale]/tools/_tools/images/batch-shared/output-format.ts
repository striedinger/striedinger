import type { CanvasImageType } from "../../../../../../lib/tools/images";

export const exportFormats = ["png", "jpeg", "webp"] as const;
export type ExportFormat = (typeof exportFormats)[number];

export const batchOutputFormats = ["keep", ...exportFormats] as const;
export type BatchOutputFormat = (typeof batchOutputFormats)[number];

export const exportFormatLabels: Readonly<Record<ExportFormat, string>> = {
  png: "PNG",
  jpeg: "JPEG",
  webp: "WebP",
};

const exportFormatTypes: Readonly<Record<ExportFormat, CanvasImageType>> = {
  png: "image/png",
  jpeg: "image/jpeg",
  webp: "image/webp",
};

/** The image type to encode: the chosen format, or for `keep` the source's type when canvases can encode it, else PNG. */
export function resolveOutputType(format: BatchOutputFormat, sourceType: string): CanvasImageType {
  if (format !== "keep") return exportFormatTypes[format];
  if (sourceType === "image/jpeg" || sourceType === "image/webp") return sourceType;
  return "image/png";
}

/** Whether the type keeps transparency; JPEG flattens it onto a background. */
export function supportsTransparency(type: CanvasImageType) {
  return type !== "image/jpeg";
}
