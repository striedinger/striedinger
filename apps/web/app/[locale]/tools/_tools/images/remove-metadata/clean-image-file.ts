import type { MetadataBlock, StripOptions } from "./metadata-report";

import {
  canvasToBlob,
  loadImageBitmap,
  type CanvasImageType,
} from "../../../../../../lib/tools/images";
import { createDrawingCanvas, getDrawingContext } from "../generators-shared/drawing-canvas";
import { detectStrippableFormat, stripMetadata, type StrippableFormat } from "./strip-metadata";

export interface CleanImageOptions extends StripOptions {
  /** Re-encodes photos with an orientation so their pixels are upright. */
  rotatePixels: boolean;
}

export interface CleanedImage {
  blob: Blob;
  kept: MetadataBlock[];
  removed: MetadataBlock[];
  rotated: boolean;
}

const mimeTypes: Readonly<Record<StrippableFormat, CanvasImageType>> = {
  jpeg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
};

export class UnsupportedFormatError extends Error {}

/** Strips a file's metadata, re-encoding it only when its pixels should be rotated upright. */
export async function cleanImageFile(
  file: File,
  options: CleanImageOptions,
): Promise<CleanedImage> {
  const bytes = new Uint8Array(await file.arrayBuffer());
  const format = detectStrippableFormat(bytes);
  if (!format) throw new UnsupportedFormatError(file.name);
  const type = mimeTypes[format];
  const result = stripMetadata(bytes, format, {
    keepColorProfile: options.keepColorProfile,
    keepOrientation: options.keepOrientation && !options.rotatePixels,
  });
  if (options.rotatePixels && result.orientation !== 1) {
    const bitmap = await loadImageBitmap(file);
    const canvas = createDrawingCanvas(bitmap.width, bitmap.height);
    getDrawingContext(canvas).drawImage(bitmap, 0, 0);
    bitmap.close();
    const blob = await canvasToBlob(canvas, type, 0.92);
    const removed = result.removed.concat(
      result.kept.filter(function isProfile(block) {
        return block.kind === "colorProfile";
      }),
    );
    return { blob, kept: [], removed, rotated: true };
  }
  return {
    blob: new Blob([result.bytes as Uint8Array<ArrayBuffer>], { type }),
    kept: result.kept,
    removed: result.removed,
    rotated: false,
  };
}
