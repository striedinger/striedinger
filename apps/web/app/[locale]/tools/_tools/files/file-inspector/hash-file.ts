export interface FileHashes {
  CRC32: string;
  MD5: string;
  "SHA-1": string;
  "SHA-256": string;
}

/**
 * Hashes a file with CRC32, MD5, SHA-1, and SHA-256 in one streamed pass, so files larger
 * than memory can be hashed. Progress runs from 0 to 1; aborting the signal stops reading.
 */
export async function hashFile(
  file: Blob,
  onProgress: (progress: number) => void,
  signal?: AbortSignal,
): Promise<FileHashes> {
  const { createCRC32, createMD5, createSHA1, createSHA256 } = await import("hash-wasm");
  const hashers = await Promise.all([createCRC32(), createMD5(), createSHA1(), createSHA256()]);
  for (const hasher of hashers) hasher.init();
  const reader = file.stream().getReader();
  let processed = 0;
  let lastReport = 0;
  for (;;) {
    if (signal?.aborted) {
      void reader.cancel();
      signal.throwIfAborted();
    }
    // oxlint-disable-next-line no-await-in-loop -- Chunks are hashed in order as the file streams.
    const { done, value } = await reader.read();
    if (done) break;
    for (const hasher of hashers) hasher.update(value);
    processed += value.byteLength;
    const now = performance.now();
    if (now - lastReport > 100) {
      lastReport = now;
      onProgress(file.size === 0 ? 1 : processed / file.size);
    }
  }
  const [crc32, md5, sha1, sha256] = hashers.map(function digest(hasher) {
    return hasher.digest("hex");
  });
  return { CRC32: crc32 ?? "", MD5: md5 ?? "", "SHA-1": sha1 ?? "", "SHA-256": sha256 ?? "" };
}
