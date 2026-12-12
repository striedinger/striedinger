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
  readonly kind: MetadataKind;
  readonly size: number;
}

export interface StripOptions {
  readonly keepColorProfile: boolean;
  readonly keepOrientation: boolean;
}

export interface StripResult {
  readonly bytes: Readonly<Uint8Array>;
  readonly kept: readonly MetadataBlock[];
  readonly orientation: number;
  readonly removed: readonly MetadataBlock[];
}

export function joinBytes(parts: readonly Readonly<Uint8Array>[]) {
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

export function startsWithAscii(bytes: Readonly<Uint8Array>, offset: number, text: string) {
  if (offset + text.length > bytes.length) return false;
  for (let index = 0; index < text.length; index += 1) {
    if (bytes[offset + index] !== text.codePointAt(index)) return false;
  }
  return true;
}
