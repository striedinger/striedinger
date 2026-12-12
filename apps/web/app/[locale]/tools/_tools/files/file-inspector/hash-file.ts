export interface FileHashes {
  readonly CRC32: string;
  readonly MD5: string;
  readonly "SHA-1": string;
  readonly "SHA-256": string;
}

export async function hashFile(
  file: Blob,
  onProgress: (progress: number) => void,
  signal?: Readonly<AbortSignal>,
): Promise<FileHashes> {
  const { createCRC32, createMD5, createSHA1, createSHA256 } = await import("hash-wasm");
  const hashers = await Promise.all([createCRC32(), createMD5(), createSHA1(), createSHA256()]);
  for (const hasher of hashers) hasher.init();
  signal?.throwIfAborted();
  let processed = 0;
  let lastReport = 0;
  for await (const value of file.stream()) {
    signal?.throwIfAborted();
    for (const hasher of hashers) hasher.update(value);
    processed += value.byteLength;
    const now = performance.now();
    if (now - lastReport > 100) {
      lastReport = now;
      onProgress(file.size === 0 ? 1 : processed / file.size);
    }
  }
  const [crc32, md5, sha1, sha256] = hashers.map(function digest(hasher: {
    readonly digest: (encoding: "hex") => string;
  }) {
    return hasher.digest("hex");
  });
  return { CRC32: crc32 ?? "", MD5: md5 ?? "", "SHA-1": sha1 ?? "", "SHA-256": sha256 ?? "" };
}
