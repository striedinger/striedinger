/** What a TIFF/EXIF block reveals about the photo that matters when it is stripped. */
export interface TiffSummary {
  hasLocation: boolean;
  /** The EXIF orientation from 1 to 8; 1 means upright. */
  orientation: number;
}

const orientationTag = 0x01_12;
const gpsPointerTag = 0x88_25;

/** Reads the orientation and whether a GPS block exists from TIFF bytes (`II*\0` or `MM\0*`). */
export function readTiffSummary(tiff: Uint8Array): TiffSummary {
  const summary: TiffSummary = { hasLocation: false, orientation: 1 };
  if (tiff.length < 8) return summary;
  const view = new DataView(tiff.buffer, tiff.byteOffset, tiff.byteLength);
  const byteOrder = view.getUint16(0);
  if (byteOrder !== 0x49_49 && byteOrder !== 0x4d_4d) return summary;
  const littleEndian = byteOrder === 0x49_49;
  const ifdOffset = view.getUint32(4, littleEndian);
  if (ifdOffset + 2 > tiff.length) return summary;
  const entryCount = view.getUint16(ifdOffset, littleEndian);
  for (let index = 0; index < entryCount; index += 1) {
    const entryOffset = ifdOffset + 2 + index * 12;
    if (entryOffset + 12 > tiff.length) break;
    const tag = view.getUint16(entryOffset, littleEndian);
    if (tag === orientationTag) {
      const value = view.getUint16(entryOffset + 8, littleEndian);
      if (value >= 1 && value <= 8) summary.orientation = value;
    } else if (tag === gpsPointerTag) {
      summary.hasLocation = view.getUint32(entryOffset + 8, littleEndian) > 0;
    }
  }
  return summary;
}

/** Builds the smallest TIFF block that records only an orientation. */
export function createOrientationTiff(orientation: number) {
  const bytes = new Uint8Array(26);
  const view = new DataView(bytes.buffer);
  view.setUint16(0, 0x4d_4d);
  view.setUint16(2, 42);
  view.setUint32(4, 8);
  view.setUint16(8, 1);
  view.setUint16(10, orientationTag);
  view.setUint16(12, 3);
  view.setUint32(14, 1);
  view.setUint16(18, orientation);
  view.setUint32(22, 0);
  return bytes;
}
