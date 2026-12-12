import { encodeBase64, type Base64Options } from "./base64-codec";

const sliceBytes = 3 * 1024 * 1024;

export async function encodeFileBase64(
  file: Blob,
  options: Base64Options,
  onProgress: (fraction: number) => void,
  signal: AbortSignal,
) {
  const parts: string[] = [];
  for (let offset = 0; offset < file.size; offset += sliceBytes) {
    signal.throwIfAborted();
    // oxlint-disable-next-line no-await-in-loop
    const bytes = new Uint8Array(await file.slice(offset, offset + sliceBytes).arrayBuffer());
    const isLast = offset + sliceBytes >= file.size;
    parts.push(encodeBase64(bytes, { ...options, padding: isLast && options.padding }));
    onProgress(Math.min(1, (offset + bytes.length) / file.size));
  }
  return parts.join("");
}
