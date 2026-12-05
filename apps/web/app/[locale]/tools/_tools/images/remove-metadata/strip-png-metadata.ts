import type { MetadataBlock, MetadataKind, StripOptions, StripResult } from "./metadata-report";

import { crc32 } from "../generators-shared/crc32";
import { joinBytes } from "./metadata-report";
import { createOrientationTiff, readTiffSummary } from "./tiff-summary";

const pngSignature = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

const metadataChunks: Readonly<Record<string, MetadataKind>> = {
  tEXt: "text",
  zTXt: "text",
  iTXt: "text",
  tIME: "timestamp",
  eXIf: "exif",
  caBX: "other",
};

/**
 * Removes text, EXIF, and timestamp chunks from a PNG, copying every image chunk byte for
 * byte. The ICC profile (`iCCP`) stays when asked.
 */
export function stripPngMetadata(bytes: Uint8Array, options: StripOptions): StripResult {
  if (!isPng(bytes)) throw new Error("Not a PNG file.");
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const parts: Uint8Array[] = [bytes.subarray(0, 8)];
  const removed: MetadataBlock[] = [];
  const kept: MetadataBlock[] = [];
  let orientation = 1;
  let exifIndex = -1;
  let offset = 8;

  while (offset + 12 <= bytes.length) {
    const length = view.getUint32(offset);
    const chunkEnd = offset + 12 + length;
    if (chunkEnd > bytes.length) throw new Error("The PNG structure is damaged.");
    const type = String.fromCodePoint(...bytes.subarray(offset + 4, offset + 8));
    const chunk = bytes.subarray(offset, chunkEnd);
    const metadataKind = metadataChunks[type];

    if (type === "eXIf") {
      const summary = readTiffSummary(bytes.subarray(offset + 8, offset + 8 + length));
      orientation = summary.orientation;
      exifIndex = parts.length;
      removed.push({ kind: "exif", size: chunk.length });
      if (summary.hasLocation) removed.push({ kind: "location", size: 0 });
    } else if (metadataKind) {
      removed.push({ kind: metadataKind, size: chunk.length });
    } else if (type === "iCCP") {
      if (options.keepColorProfile) {
        parts.push(chunk);
        kept.push({ kind: "colorProfile", size: chunk.length });
      } else {
        removed.push({ kind: "colorProfile", size: chunk.length });
      }
    } else {
      parts.push(chunk);
    }
    offset = chunkEnd;
    if (type === "IEND") break;
  }

  if (offset < bytes.length) removed.push({ kind: "trailer", size: bytes.length - offset });
  if (options.keepOrientation && orientation !== 1 && exifIndex >= 0) {
    const exifChunk = createPngChunk("eXIf", createOrientationTiff(orientation));
    parts.splice(exifIndex, 0, exifChunk);
    kept.push({ kind: "exif", size: exifChunk.length });
  }
  return { bytes: joinBytes(parts), kept, orientation, removed };
}

function isPng(bytes: Uint8Array) {
  return pngSignature.every(function matchesSignature(byte, index) {
    return bytes[index] === byte;
  });
}

/** Builds a PNG chunk with its length and CRC. */
export function createPngChunk(type: string, data: Uint8Array) {
  const chunk = new Uint8Array(12 + data.length);
  const view = new DataView(chunk.buffer);
  view.setUint32(0, data.length);
  for (let index = 0; index < 4; index += 1) chunk[4 + index] = type.codePointAt(index) ?? 0;
  chunk.set(data, 8);
  view.setUint32(8 + data.length, crc32(chunk, 4, 8 + data.length));
  return chunk;
}
