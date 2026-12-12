import { processBatch, range } from "../../../../../../lib/batch";
import { findBytes } from "./hex-format";

const chunkLength = 4 * 1024 * 1024;

export async function searchBlob(
  blob: Blob,
  needle: Readonly<Uint8Array>,
  start: number,
  end = blob.size,
  isCancelled: () => boolean = returnFalse,
): Promise<number | null> {
  for await (const position of processBatch(range(start, end, chunkLength))) {
    if (isCancelled()) return null;
    const sliceEnd = Math.min(end, position + chunkLength + needle.length - 1);

    const chunk = new Uint8Array(await blob.slice(position, sliceEnd).arrayBuffer());
    const index = findBytes(chunk, needle);
    if (index !== -1) return position + index;
  }
  return null;
}

function returnFalse() {
  return false;
}
