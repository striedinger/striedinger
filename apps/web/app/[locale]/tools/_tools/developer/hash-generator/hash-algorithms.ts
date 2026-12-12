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

export function formatDigest(digest: Readonly<Uint8Array>, format: DigestFormat) {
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

export function parseChecksum(text: string) {
  const compact = text.trim().replaceAll(/[\s:]/gu, "");
  if (!compact) return null;
  if (/^[\da-f]+$/iu.test(compact) && compact.length % 2 === 0) {
    return Uint8Array.from(compact.match(/../gu) ?? [], function parsePair(pair) {
      return Number.parseInt(pair, 16);
    });
  }
  if (/^[\d+/a-z]+={0,2}$/iu.test(compact) && compact.length % 4 === 0) {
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

function sameBytes(left: Readonly<Uint8Array>, right: Readonly<Uint8Array>) {
  return (
    left.length === right.length &&
    left.every(function matchesByte(byte, index) {
      return byte === right[index];
    })
  );
}

export function findMatchingAlgorithms<
  DigestsType extends Partial<Record<HashAlgorithm, Uint8Array>>,
>(expected: Readonly<Uint8Array>, digests: Readonly<DigestsType>) {
  return hashAlgorithms.filter(function matchesExpected(algorithm) {
    const digest = digests[algorithm];
    return digest !== undefined && sameBytes(digest, expected);
  });
}

export interface ChecksumListEntry {
  readonly digest: Readonly<Uint8Array>;
  readonly fileName: string;
}

export function parseChecksumList(text: string): ChecksumListEntry[] {
  const entries: ChecksumListEntry[] = [];
  for (const line of text.split(/\r?\n/u)) {
    const trimmed = line.trim();
    const bsd = /^[\w-]+\s*\((.+)\)\s*=\s*([\da-f]+)$/iu.exec(trimmed);
    const gnu = /^\\?([\da-f]{8,})\s+[* ]?(.+)$/iu.exec(trimmed);
    const fileName = bsd ? bsd[1] : gnu?.[2];
    const hex = bsd ? bsd[2] : gnu?.[1];
    if (fileName === undefined || hex === undefined) continue;
    const digest = parseChecksum(hex);
    if (digest) entries.push({ digest, fileName: fileName.replace(/^\.\//u, "").trim() });
  }
  return entries;
}

export function verifyAgainstList<DigestsType extends Partial<Record<HashAlgorithm, Uint8Array>>>(
  fileName: string,
  digests: Readonly<DigestsType>,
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
