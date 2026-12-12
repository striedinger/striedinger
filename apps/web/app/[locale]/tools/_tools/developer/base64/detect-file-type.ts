import { hasText } from "../../../../../../lib/values";
export interface DetectedFileType {
  readonly extension: string;
  readonly mimeType: string;
}

interface Signature {
  readonly bytes: readonly (number | null)[];
  readonly offset?: number;
  readonly type: DetectedFileType;
}

const signatures: readonly Signature[] = [
  { bytes: [0x89, 0x50, 0x4e, 0x47], type: { mimeType: "image/png", extension: "png" } },
  { bytes: [0xff, 0xd8, 0xff], type: { mimeType: "image/jpeg", extension: "jpg" } },
  { bytes: [0x47, 0x49, 0x46, 0x38], type: { mimeType: "image/gif", extension: "gif" } },
  {
    bytes: [0x52, 0x49, 0x46, 0x46, null, null, null, null, 0x57, 0x45, 0x42, 0x50],
    type: { mimeType: "image/webp", extension: "webp" },
  },
  {
    bytes: [0x52, 0x49, 0x46, 0x46, null, null, null, null, 0x57, 0x41, 0x56, 0x45],
    type: { mimeType: "audio/wav", extension: "wav" },
  },
  {
    bytes: [0x66, 0x74, 0x79, 0x70, 0x61, 0x76, 0x69, 0x66],
    offset: 4,
    type: { mimeType: "image/avif", extension: "avif" },
  },
  {
    bytes: [0x66, 0x74, 0x79, 0x70, 0x68, 0x65, 0x69, 0x63],
    offset: 4,
    type: { mimeType: "image/heic", extension: "heic" },
  },
  {
    bytes: [0x66, 0x74, 0x79, 0x70, 0x71, 0x74],
    offset: 4,
    type: { mimeType: "video/quicktime", extension: "mov" },
  },
  { bytes: [0x66, 0x74, 0x79, 0x70], offset: 4, type: { mimeType: "video/mp4", extension: "mp4" } },
  { bytes: [0x42, 0x4d], type: { mimeType: "image/bmp", extension: "bmp" } },
  { bytes: [0x00, 0x00, 0x01, 0x00], type: { mimeType: "image/x-icon", extension: "ico" } },
  { bytes: [0x49, 0x49, 0x2a, 0x00], type: { mimeType: "image/tiff", extension: "tif" } },
  { bytes: [0x4d, 0x4d, 0x00, 0x2a], type: { mimeType: "image/tiff", extension: "tif" } },
  { bytes: [0x25, 0x50, 0x44, 0x46], type: { mimeType: "application/pdf", extension: "pdf" } },
  { bytes: [0x50, 0x4b, 0x03, 0x04], type: { mimeType: "application/zip", extension: "zip" } },
  { bytes: [0x1f, 0x8b], type: { mimeType: "application/gzip", extension: "gz" } },
  {
    bytes: [0x37, 0x7a, 0xbc, 0xaf, 0x27, 0x1c],
    type: { mimeType: "application/x-7z-compressed", extension: "7z" },
  },
  { bytes: [0x49, 0x44, 0x33], type: { mimeType: "audio/mpeg", extension: "mp3" } },
  { bytes: [0xff, 0xfb], type: { mimeType: "audio/mpeg", extension: "mp3" } },
  { bytes: [0x4f, 0x67, 0x67, 0x53], type: { mimeType: "audio/ogg", extension: "ogg" } },
  { bytes: [0x66, 0x4c, 0x61, 0x43], type: { mimeType: "audio/flac", extension: "flac" } },
  { bytes: [0x1a, 0x45, 0xdf, 0xa3], type: { mimeType: "video/webm", extension: "webm" } },
  { bytes: [0x77, 0x4f, 0x46, 0x32], type: { mimeType: "font/woff2", extension: "woff2" } },
  { bytes: [0x77, 0x4f, 0x46, 0x46], type: { mimeType: "font/woff", extension: "woff" } },
  { bytes: [0x00, 0x01, 0x00, 0x00, 0x00], type: { mimeType: "font/ttf", extension: "ttf" } },
  { bytes: [0x4f, 0x54, 0x54, 0x4f], type: { mimeType: "font/otf", extension: "otf" } },
  { bytes: [0x00, 0x61, 0x73, 0x6d], type: { mimeType: "application/wasm", extension: "wasm" } },
];

const textDecoder = new TextDecoder("utf-8", { fatal: true });

function matchesSignature(bytes: Readonly<Uint8Array>, signature: Signature) {
  const offset = signature.offset ?? 0;
  if (bytes.length < offset + signature.bytes.length) return false;
  return signature.bytes.every(function matchesByte(expected, index) {
    return expected === null || bytes[offset + index] === expected;
  });
}

function hasBinaryControlCharacters(text: string) {
  for (let index = 0; index < text.length; index += 1) {
    const code = text.codePointAt(index) ?? 0;
    if (code < 0x20 && code !== 0x09 && code !== 0x0a && code !== 0x0c && code !== 0x0d)
      return true;
  }
  return false;
}

export function readAsText(bytes: Readonly<Uint8Array>) {
  try {
    const text = textDecoder.decode(bytes);
    return hasBinaryControlCharacters(text) ? null : text;
  } catch {
    return null;
  }
}

export function detectFileType(bytes: Readonly<Uint8Array>): DetectedFileType {
  for (const signature of signatures) {
    if (matchesSignature(bytes, signature)) return signature.type;
  }
  const text = readAsText(bytes.subarray(0, 4_096));
  if (text === null) return { mimeType: "application/octet-stream", extension: "bin" };
  const start = text.trimStart().slice(0, 256).toLowerCase();
  if (start.startsWith("<svg") || (start.startsWith("<?xml") && start.includes("<svg"))) {
    return { mimeType: "image/svg+xml", extension: "svg" };
  }
  if (start.startsWith("<!doctype html") || start.startsWith("<html")) {
    return { mimeType: "text/html", extension: "html" };
  }
  if (start.startsWith("<?xml")) return { mimeType: "application/xml", extension: "xml" };
  if (start.startsWith("{") || start.startsWith("[")) {
    return { mimeType: "application/json", extension: "json" };
  }
  return { mimeType: "text/plain", extension: "txt" };
}

const extensionsByMimeType: Readonly<Record<string, string>> = {
  "image/svg+xml": "svg",
  "image/jpeg": "jpg",
  "text/plain": "txt",
  "text/css": "css",
  "text/csv": "csv",
  "text/javascript": "js",
  "application/javascript": "js",
};

export function getExtensionForMimeType(mimeType: string) {
  const known = extensionsByMimeType[mimeType.toLowerCase()];
  if (hasText(known)) return known;
  const subtype = mimeType.split("/")[1]?.split("+")[0]?.replace(/^x-/u, "");
  return hasText(subtype) && /^[\da-z.-]{1,10}$/iu.test(subtype) ? subtype : "bin";
}
