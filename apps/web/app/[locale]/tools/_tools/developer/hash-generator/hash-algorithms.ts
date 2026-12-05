export const hashAlgorithms = [
  "md5",
  "sha1",
  "sha224",
  "sha256",
  "sha384",
  "sha512",
  "sha3-256",
  "sha3-512",
  "blake2b",
  "blake3",
  "crc32",
] as const;

export type HashAlgorithm = (typeof hashAlgorithms)[number];

export const hashAlgorithmLabels: Readonly<Record<HashAlgorithm, string>> = {
  md5: "MD5",
  sha1: "SHA-1",
  sha224: "SHA-224",
  sha256: "SHA-256",
  sha384: "SHA-384",
  sha512: "SHA-512",
  "sha3-256": "SHA3-256",
  "sha3-512": "SHA3-512",
  blake2b: "BLAKE2b-512",
  blake3: "BLAKE3",
  crc32: "CRC32",
};

/** Algorithms that HMAC can key: the Merkle–Damgård and SHA-3 families. */
export const hmacAlgorithms: readonly HashAlgorithm[] = [
  "md5",
  "sha1",
  "sha224",
  "sha256",
  "sha384",
  "sha512",
  "sha3-256",
  "sha3-512",
];

export const digestFormats = ["hex", "hex-upper", "base64"] as const;
export type DigestFormat = (typeof digestFormats)[number];

/** Writes a digest as lowercase hex, uppercase hex, or Base64. */
export function formatDigest(digest: Uint8Array, format: DigestFormat) {
  if (format === "base64") {
    let binary = "";
    for (const byte of digest) binary += String.fromCodePoint(byte);
    return btoa(binary);
  }
  const hex = Array.from(digest, function formatByte(byte) {
    return byte.toString(16).padStart(2, "0");
  }).join("");
  return format === "hex-upper" ? hex.toUpperCase() : hex;
}

/**
 * Reads a pasted checksum as bytes, whether hex (any case, with or without spaces or colons)
 * or Base64. Returns null when it is neither.
 */
export function parseChecksum(text: string) {
  const compact = text.trim().replaceAll(/[\s:]/g, "");
  if (!compact) return null;
  if (/^[\da-f]+$/i.test(compact) && compact.length % 2 === 0) {
    return Uint8Array.from(compact.match(/../g) ?? [], function parsePair(pair) {
      return Number.parseInt(pair, 16);
    });
  }
  if (/^[\d+/a-z]+={0,2}$/i.test(compact) && compact.length % 4 === 0) {
    try {
      return Uint8Array.from(atob(compact), function readByte(character) {
        return character.codePointAt(0) ?? 0;
      });
    } catch {
      return null;
    }
  }
  return null;
}

function sameBytes(left: Uint8Array, right: Uint8Array) {
  return (
    left.length === right.length &&
    left.every(function matchesByte(byte, index) {
      return byte === right[index];
    })
  );
}

/** The algorithms whose digest equals the expected checksum. */
export function findMatchingAlgorithms(
  expected: Uint8Array,
  digests: Partial<Record<HashAlgorithm, Uint8Array>>,
) {
  return hashAlgorithms.filter(function matchesExpected(algorithm) {
    const digest = digests[algorithm];
    return digest !== undefined && sameBytes(digest, expected);
  });
}

export interface ChecksumListEntry {
  digest: Uint8Array;
  fileName: string;
}

/**
 * Reads checksum files such as `SHA256SUMS`: GNU lines (`<hex>  name` or `<hex> *name`) and
 * BSD lines (`SHA256 (name) = <hex>`). Unreadable lines are skipped.
 */
export function parseChecksumList(text: string): ChecksumListEntry[] {
  const entries: ChecksumListEntry[] = [];
  for (const line of text.split(/\r?\n/)) {
    const trimmed = line.trim();
    const bsd = /^[\w-]+\s*\((.+)\)\s*=\s*([\da-f]+)$/i.exec(trimmed);
    const gnu = /^\\?([\da-f]{8,})\s+[* ]?(.+)$/i.exec(trimmed);
    const fileName = bsd ? bsd[1] : gnu?.[2];
    const hex = bsd ? bsd[2] : gnu?.[1];
    if (fileName === undefined || hex === undefined) continue;
    const digest = parseChecksum(hex);
    if (digest) entries.push({ digest, fileName: fileName.replace(/^\.\//, "").trim() });
  }
  return entries;
}

/** Checks a file's digests against a checksum list entry with the same name. */
export function verifyAgainstList(
  fileName: string,
  digests: Partial<Record<HashAlgorithm, Uint8Array>>,
  entries: readonly ChecksumListEntry[],
) {
  const entry = entries.find(function matchesName(candidate) {
    return candidate.fileName === fileName || candidate.fileName.endsWith(`/${fileName}`);
  });
  if (!entry) return "not-listed" as const;
  const comparable = hashAlgorithms.some(function hasSameLength(algorithm) {
    return digests[algorithm]?.length === entry.digest.length;
  });
  if (!comparable) return "not-computed" as const;
  return findMatchingAlgorithms(entry.digest, digests).length > 0
    ? ("match" as const)
    : ("mismatch" as const);
}
