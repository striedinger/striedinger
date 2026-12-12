import type { IHasher } from "hash-wasm";

import {
  createBLAKE2b,
  createBLAKE3,
  createCRC32,
  createHMAC,
  createMD5,
  createSHA1,
  createSHA224,
  createSHA256,
  createSHA3,
  createSHA384,
  createSHA512,
} from "hash-wasm";

import { processBatch, range } from "../../../../../../lib/batch";
import { hmacAlgorithms, type HashAlgorithm } from "./hash-algorithms";

function createPlainHasher(algorithm: HashAlgorithm): Promise<IHasher> {
  switch (algorithm) {
    case "md5":
      return createMD5();
    case "sha1":
      return createSHA1();
    case "sha224":
      return createSHA224();
    case "sha256":
      return createSHA256();
    case "sha384":
      return createSHA384();
    case "sha512":
      return createSHA512();
    case "sha3-256":
      return createSHA3(256);
    case "sha3-512":
      return createSHA3(512);
    case "blake2b":
      return createBLAKE2b(512);
    case "blake3":
      return createBLAKE3();
    case "crc32":
      return createCRC32();
    default:
      throw new RangeError("Unexpected algorithm");
  }
}

async function createHashers(
  algorithms: readonly HashAlgorithm[],
  hmacKey: Readonly<Uint8Array | null>,
) {
  const selected = hmacKey
    ? algorithms.filter(function supportsHmac(algorithm) {
        return hmacAlgorithms.includes(algorithm);
      })
    : algorithms;
  const hashers = await Promise.all(
    selected.map(function createHasher(algorithm) {
      return hmacKey
        ? createHMAC(createPlainHasher(algorithm), hmacKey)
        : createPlainHasher(algorithm);
    }),
  );
  return selected.map(function pairHasher(algorithm, index) {
    const hasher = hashers[index];
    if (!hasher) throw new Error(`Missing hasher for ${algorithm}`);
    hasher.init();
    return [algorithm, hasher] as const;
  });
}

export type HashDigests = Partial<Record<HashAlgorithm, Uint8Array>>;

export async function hashBytes(
  bytes: Readonly<Uint8Array>,
  algorithms: readonly HashAlgorithm[],
  hmacKey: Readonly<Uint8Array | null>,
): Promise<HashDigests> {
  const hashers = await createHashers(algorithms, hmacKey);
  const digests: HashDigests = {};
  for (const [algorithm, hasher] of hashers) {
    hasher.update(bytes);
    digests[algorithm] = hasher.digest("binary");
  }
  return digests;
}

const sliceBytes = 8 * 1024 * 1024;

export async function hashBlob(
  blob: Blob,
  algorithms: readonly HashAlgorithm[],
  hmacKey: Readonly<Uint8Array | null>,
  onProgress: (bytesHashed: number) => void,
): Promise<HashDigests> {
  const hashers = await createHashers(algorithms, hmacKey);
  for await (const offset of processBatch(range(0, blob.size, sliceBytes))) {
    const bytes = new Uint8Array(await blob.slice(offset, offset + sliceBytes).arrayBuffer());
    for (const [, hasher] of hashers) hasher.update(bytes);
    onProgress(offset + bytes.length);
  }
  const digests: HashDigests = {};
  for (const [algorithm, hasher] of hashers) digests[algorithm] = hasher.digest("binary");
  return digests;
}
