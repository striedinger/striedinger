/** Shannon entropy in bits per byte, from 0 (one repeated byte) to 8 (random data). */
export function shannonEntropy(counts: ArrayLike<number>, total: number) {
  if (total === 0) return 0;
  let entropy = 0;
  for (let index = 0; index < counts.length; index += 1) {
    const count = counts[index] ?? 0;
    if (count === 0) continue;
    const probability = count / total;
    entropy -= probability * Math.log2(probability);
  }
  return entropy;
}

const sampleCount = 64;
const sampleLength = 65_536;

/**
 * Estimates a file's entropy from evenly spaced samples, so a multi-gigabyte file reads at
 * most four megabytes.
 */
export async function estimateEntropy(file: Blob) {
  const counts = new Uint32Array(256);
  let total = 0;
  const step =
    file.size <= sampleCount * sampleLength ? sampleLength : Math.floor(file.size / sampleCount);
  for (let start = 0; start < file.size; start += step) {
    // oxlint-disable-next-line no-await-in-loop -- One sample at a time keeps memory bounded on huge files.
    const sample = new Uint8Array(await file.slice(start, start + sampleLength).arrayBuffer());
    for (const byte of sample) counts[byte] = (counts[byte] ?? 0) + 1;
    total += sample.length;
  }
  return shannonEntropy(counts, total);
}
