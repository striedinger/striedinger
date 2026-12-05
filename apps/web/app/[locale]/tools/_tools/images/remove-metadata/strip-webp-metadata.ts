import type { MetadataBlock, StripOptions, StripResult } from "./metadata-report";

import { joinBytes, startsWithAscii } from "./metadata-report";
import { createOrientationTiff, readTiffSummary } from "./tiff-summary";

const iccFlag = 0x20;
const exifFlag = 0x08;
const xmpFlag = 0x04;

/**
 * Removes the EXIF and XMP chunks from a WebP, and the ICC profile unless it is kept, then
 * updates the VP8X feature flags and the RIFF size so the file stays valid.
 */
export function stripWebpMetadata(bytes: Uint8Array, options: StripOptions): StripResult {
  if (!startsWithAscii(bytes, 0, "RIFF") || !startsWithAscii(bytes, 8, "WEBP")) {
    throw new Error("Not a WebP file.");
  }
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const riffEnd = Math.min(bytes.length, 8 + view.getUint32(4, true));
  const chunks: Uint8Array[] = [];
  const removed: MetadataBlock[] = [];
  const kept: MetadataBlock[] = [];
  let orientation = 1;
  let exifIndex = -1;
  let vp8xIndex = -1;
  let hasIcc = false;
  let offset = 12;

  while (offset + 8 <= riffEnd) {
    const fourcc = String.fromCodePoint(...bytes.subarray(offset, offset + 4));
    const size = view.getUint32(offset + 4, true);
    const chunkEnd = offset + 8 + size + (size % 2);
    if (offset + 8 + size > riffEnd) throw new Error("The WebP structure is damaged.");
    const chunk = bytes.subarray(offset, Math.min(chunkEnd, riffEnd));

    if (fourcc === "EXIF") {
      const payload = bytes.subarray(offset + 8, offset + 8 + size);
      const tiff = startsWithAscii(payload, 0, "Exif\0") ? payload.subarray(6) : payload;
      const summary = readTiffSummary(tiff);
      orientation = summary.orientation;
      exifIndex = chunks.length;
      removed.push({ kind: "exif", size: chunk.length });
      if (summary.hasLocation) removed.push({ kind: "location", size: 0 });
    } else if (fourcc === "XMP ") {
      removed.push({ kind: "xmp", size: chunk.length });
    } else if (fourcc === "ICCP" && !options.keepColorProfile) {
      removed.push({ kind: "colorProfile", size: chunk.length });
    } else {
      if (fourcc === "VP8X") vp8xIndex = chunks.length;
      if (fourcc === "ICCP") {
        hasIcc = true;
        kept.push({ kind: "colorProfile", size: chunk.length });
      }
      chunks.push(chunk);
    }
    offset = chunkEnd;
  }

  if (riffEnd < bytes.length) removed.push({ kind: "trailer", size: bytes.length - riffEnd });
  const keepsOrientation = options.keepOrientation && orientation !== 1 && exifIndex >= 0;
  if (keepsOrientation) {
    const exifChunk = createWebpChunk("EXIF", createOrientationTiff(orientation));
    chunks.splice(exifIndex, 0, exifChunk);
    kept.push({ kind: "exif", size: exifChunk.length });
  }
  const vp8x = chunks[vp8xIndex];
  if (vp8x) {
    const updated = vp8x.slice();
    let flags = (updated[8] ?? 0) & ~(iccFlag | exifFlag | xmpFlag);
    if (hasIcc) flags |= iccFlag;
    if (keepsOrientation) flags |= exifFlag;
    updated[8] = flags;
    chunks[vp8xIndex] = updated;
  }

  const header = bytes.slice(0, 12);
  const output = joinBytes([header, ...chunks]);
  new DataView(output.buffer).setUint32(4, output.length - 8, true);
  return { bytes: output, kept, orientation, removed };
}

function createWebpChunk(fourcc: string, data: Uint8Array) {
  const chunk = new Uint8Array(8 + data.length + (data.length % 2));
  for (let index = 0; index < 4; index += 1) chunk[index] = fourcc.codePointAt(index) ?? 0;
  new DataView(chunk.buffer).setUint32(4, data.length, true);
  chunk.set(data, 8);
  return chunk;
}
