import type { StripOptions, StripResult } from "./metadata-report";

import { stripJpegMetadata } from "./strip-jpeg-metadata";
import { stripPngMetadata } from "./strip-png-metadata";
import { stripWebpMetadata } from "./strip-webp-metadata";

export type StrippableFormat = "jpeg" | "png" | "webp";

/** Recognizes the formats whose metadata can be removed without re-encoding. */
export function detectStrippableFormat(bytes: Uint8Array): StrippableFormat | undefined {
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return "jpeg";
  if (bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) {
    return "png";
  }
  if (
    String.fromCodePoint(...bytes.subarray(0, 4)) === "RIFF" &&
    String.fromCodePoint(...bytes.subarray(8, 12)) === "WEBP"
  ) {
    return "webp";
  }
  return undefined;
}

/** Removes metadata from a JPEG, PNG, or WebP without re-encoding its pixels. */
export function stripMetadata(
  bytes: Uint8Array,
  format: StrippableFormat,
  options: StripOptions,
): StripResult {
  switch (format) {
    case "jpeg":
      return stripJpegMetadata(bytes, options);
    case "png":
      return stripPngMetadata(bytes, options);
    case "webp":
      return stripWebpMetadata(bytes, options);
  }
}
