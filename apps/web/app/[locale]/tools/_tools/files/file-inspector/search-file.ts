import { findBytes } from "./hex-format";

const chunkLength = 4 * 1024 * 1024;

/**
 * Finds the first offset in `[start, end)` where `needle` occurs, reading the blob in chunks
 * that overlap by the needle's length so matches across chunk edges are found.
 */
export async function searchBlob(
  blob: Blob,
  needle: Uint8Array,
  start: number,
  end = blob.size,
  isCancelled: () => boolean = returnFalse,
): Promise<number | null> {
  for (let position = start; position < end; position += chunkLength) {
    if (isCancelled()) return null;
    const sliceEnd = Math.min(end, position + chunkLength + needle.length - 1);
    // oxlint-disable-next-line no-await-in-loop -- Chunks are searched in order so the first match wins and memory stays bounded.
    const chunk = new Uint8Array(await blob.slice(position, sliceEnd).arrayBuffer());
    const index = findBytes(chunk, needle);
    if (index !== -1) return position + index;
  }
  return null;
}

function returnFalse() {
  return false;
}
