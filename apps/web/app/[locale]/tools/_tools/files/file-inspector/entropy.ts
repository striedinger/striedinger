import { processBatch, range } from "../../../../../../lib/batch";
function shannonEntropy(counts: ArrayLike<number>, total: number) {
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

export async function estimateEntropy(file: Blob) {
  const counts = new Uint32Array(256);
  let total = 0;
  const step =
    file.size <= sampleCount * sampleLength ? sampleLength : Math.floor(file.size / sampleCount);
  for await (const start of processBatch(range(0, file.size, step))) {
    const sample = new Uint8Array(await file.slice(start, start + sampleLength).arrayBuffer());
    for (const byte of sample) counts[byte] = (counts[byte] ?? 0) + 1;
    total += sample.length;
  }
  return shannonEntropy(counts, total);
}
