export type MetadataKind =
  | "exif"
  | "location"
  | "xmp"
  | "iptc"
  | "comment"
  | "text"
  | "timestamp"
  | "colorProfile"
  | "thumbnail"
  | "trailer"
  | "other";

export interface MetadataBlock {
  kind: MetadataKind;
  size: number;
}

export interface StripOptions {
  keepColorProfile: boolean;
  keepOrientation: boolean;
}

export interface StripResult {
  bytes: Uint8Array;
  kept: MetadataBlock[];
  orientation: number;
  removed: MetadataBlock[];
}

export function joinBytes(parts: readonly Uint8Array[]) {
  let length = 0;
  for (const part of parts) length += part.length;
  const joined = new Uint8Array(length);
  let offset = 0;
  for (const part of parts) {
    joined.set(part, offset);
    offset += part.length;
  }
  return joined;
}

export function startsWithAscii(bytes: Uint8Array, offset: number, text: string) {
  if (offset + text.length > bytes.length) return false;
  for (let index = 0; index < text.length; index += 1) {
    if (bytes[offset + index] !== text.codePointAt(index)) return false;
  }
  return true;
}
