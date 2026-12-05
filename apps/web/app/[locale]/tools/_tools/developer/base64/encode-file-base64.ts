import { encodeBase64, type Base64Options } from "./base64-codec";

const sliceBytes = 3 * 1024 * 1024;

/**
 * Encodes a file as Base64 a few megabytes at a time, so large files never need one huge
 * buffer and progress can be reported between slices.
 */
export async function encodeFileBase64(
  file: Blob,
  options: Base64Options,
  onProgress: (fraction: number) => void,
  signal: AbortSignal,
) {
  const parts: string[] = [];
  for (let offset = 0; offset < file.size; offset += sliceBytes) {
    signal.throwIfAborted();
    // oxlint-disable-next-line no-await-in-loop -- Reading one slice at a time bounds memory for large files.
    const bytes = new Uint8Array(await file.slice(offset, offset + sliceBytes).arrayBuffer());
    const isLast = offset + sliceBytes >= file.size;
    parts.push(encodeBase64(bytes, { ...options, padding: isLast && options.padding }));
    onProgress(Math.min(1, (offset + bytes.length) / file.size));
  }
  return parts.join("");
}
