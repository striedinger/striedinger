import type { MetadataBlock, StripOptions } from "./metadata-report";

import {
  canvasToBlob,
  loadImageBitmap,
  type CanvasImageType,
} from "../../../../../../lib/tools/images";
import { getCanvasLimits, getCanvasLimitScale } from "../batch-shared/canvas-limits";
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

/** The browser could not allocate or encode a canvas big enough to rotate the photo at full size. */
export class ImageTooLargeToRotateError extends Error {}

async function encodeUpright(file: File, type: CanvasImageType) {
  const bitmap = await loadImageBitmap(file);
  if (getCanvasLimitScale(bitmap.width, bitmap.height, getCanvasLimits()) < 1) {
    bitmap.close();
    throw new ImageTooLargeToRotateError(file.name);
  }
  let blob: Blob | null;
  try {
    const canvas = createDrawingCanvas(bitmap.width, bitmap.height);
    getDrawingContext(canvas).drawImage(bitmap, 0, 0);
    blob = await canvasToBlob(canvas, type, 0.92);
  } catch {
    blob = null;
  } finally {
    bitmap.close();
  }
  if (!blob || blob.size === 0) throw new ImageTooLargeToRotateError(file.name);
  return blob;
}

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
    const blob = await encodeUpright(file, type);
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
