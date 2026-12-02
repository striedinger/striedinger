import type { MetadataBlock, StripOptions, StripResult } from "./metadata-report";

import { joinBytes, startsWithAscii } from "./metadata-report";
import { createOrientationTiff, readTiffSummary } from "./tiff-summary";

const startOfScan = 0xda;
const endOfImage = 0xd9;

/**
 * Removes metadata segments from a JPEG without touching its compressed image data: EXIF and
 * XMP (APP1), IPTC (APP13), comments, other application segments, and bytes after the image.
 * JFIF (APP0) and Adobe (APP14) stay because decoders need them; the ICC profile (APP2) stays
 * when asked.
 */
export function stripJpegMetadata(bytes: Uint8Array, options: StripOptions): StripResult {
  if (bytes[0] !== 0xff || bytes[1] !== 0xd8) throw new Error("Not a JPEG file.");
  const parts: Uint8Array[] = [bytes.subarray(0, 2)];
  const removed: MetadataBlock[] = [];
  const kept: MetadataBlock[] = [];
  let orientation = 1;
  let offset = 2;
  let orientationIndex = 1;

  while (offset < bytes.length) {
    if (bytes[offset] !== 0xff) throw new Error("The JPEG structure is damaged.");
    const marker = bytes[offset + 1] ?? 0;
    if (marker === 0xff) {
      offset += 1;
      continue;
    }
    if (marker === endOfImage) {
      parts.push(bytes.subarray(offset, offset + 2));
      offset += 2;
      break;
    }
    if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) {
      parts.push(bytes.subarray(offset, offset + 2));
      offset += 2;
      continue;
    }
    const length = ((bytes[offset + 2] ?? 0) << 8) | (bytes[offset + 3] ?? 0);
    const segmentEnd = offset + 2 + length;
    if (length < 2 || segmentEnd > bytes.length) throw new Error("The JPEG structure is damaged.");
    const segment = bytes.subarray(offset, segmentEnd);
    const payloadOffset = offset + 4;

    if (marker === startOfScan) {
      const scanEnd = findEntropyEnd(bytes, segmentEnd);
      parts.push(bytes.subarray(offset, scanEnd));
      offset = scanEnd;
      continue;
    }

    const kind = classifySegment(bytes, marker, payloadOffset);
    if (kind === "keep") {
      if (marker === 0xe0 && parts.length === 1) orientationIndex = 2;
      parts.push(segment);
    } else if (kind === "colorProfile" && options.keepColorProfile) {
      parts.push(segment);
      kept.push({ kind, size: segment.length });
    } else if (kind === "exif") {
      const summary = readTiffSummary(bytes.subarray(payloadOffset + 6, segmentEnd));
      orientation = summary.orientation;
      removed.push({ kind: "exif", size: segment.length });
      if (summary.hasLocation) removed.push({ kind: "location", size: 0 });
    } else {
      removed.push({ kind, size: segment.length });
    }
    offset = segmentEnd;
  }

  if (offset < bytes.length) removed.push({ kind: "trailer", size: bytes.length - offset });
  if (options.keepOrientation && orientation !== 1) {
    const exifSegment = createExifSegment(orientation);
    parts.splice(orientationIndex, 0, exifSegment);
    kept.push({ kind: "exif", size: exifSegment.length });
  }
  return { bytes: joinBytes(parts), kept, orientation, removed };
}

type SegmentKind = MetadataBlock["kind"] | "keep";

function classifySegment(bytes: Uint8Array, marker: number, payloadOffset: number): SegmentKind {
  if (marker === 0xfe) return "comment";
  if (marker === 0xe0) return startsWithAscii(bytes, payloadOffset, "JFXX") ? "thumbnail" : "keep";
  if (marker === 0xe1) {
    if (startsWithAscii(bytes, payloadOffset, "Exif\0")) return "exif";
    return startsWithAscii(bytes, payloadOffset, "http://ns.adobe.com/") ? "xmp" : "other";
  }
  if (marker === 0xe2) {
    return startsWithAscii(bytes, payloadOffset, "ICC_PROFILE\0") ? "colorProfile" : "other";
  }
  if (marker === 0xed) return "iptc";
  if (marker === 0xee) return "keep";
  if (marker >= 0xe3 && marker <= 0xef) return "other";
  return "keep";
}

/** Finds where entropy-coded data ends: the next marker that is not stuffing or a restart. */
function findEntropyEnd(bytes: Uint8Array, start: number) {
  let index = start;
  while (index < bytes.length - 1) {
    if (bytes[index] === 0xff) {
      const next = bytes[index + 1] ?? 0;
      if (next !== 0 && !(next >= 0xd0 && next <= 0xd7) && next !== 0xff) return index;
      index += next === 0xff ? 1 : 2;
    } else {
      index += 1;
    }
  }
  return bytes.length;
}

function createExifSegment(orientation: number) {
  const tiff = createOrientationTiff(orientation);
  const segment = new Uint8Array(4 + 6 + tiff.length);
  const length = segment.length - 2;
  segment.set([0xff, 0xe1, length >> 8, length & 0xff]);
  segment.set([0x45, 0x78, 0x69, 0x66, 0, 0], 4);
  segment.set(tiff, 10);
  return segment;
}
