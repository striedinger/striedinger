/** Fills a buffer with random bytes; tests pass a deterministic source. */
export type RandomBytes = (length: number) => Uint8Array;

const maximumRandomRequest = 65_536;

/** Random bytes from `crypto.getRandomValues`, in requests of at most 64 KiB. */
export function cryptoRandomBytes(length: number) {
  const bytes = new Uint8Array(length);
  for (let offset = 0; offset < length; offset += maximumRandomRequest) {
    crypto.getRandomValues(bytes.subarray(offset, offset + maximumRandomRequest));
  }
  return bytes;
}

function toHex(bytes: Uint8Array) {
  return Array.from(bytes, function formatByte(byte) {
    return byte.toString(16).padStart(2, "0");
  }).join("");
}

function formatUuid(bytes: Uint8Array) {
  const hex = toHex(bytes);
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

function setVersionAndVariant(bytes: Uint8Array, version: number) {
  bytes[6] = ((bytes[6] ?? 0) & 0x0f) | (version << 4);
  bytes[8] = ((bytes[8] ?? 0) & 0x3f) | 0x80;
}

/** A random UUID version 4 (RFC 9562). */
export function createUuidV4(randomBytes: RandomBytes) {
  const bytes = randomBytes(16);
  setVersionAndVariant(bytes, 4);
  return formatUuid(bytes);
}

function writeTimestamp(bytes: Uint8Array, timestamp: number, length: number) {
  let remaining = timestamp;
  for (let index = length - 1; index >= 0; index -= 1) {
    bytes[index] = remaining % 256;
    remaining = Math.floor(remaining / 256);
  }
}

/**
 * Creates UUID version 7 values: a 48-bit Unix millisecond timestamp, then 12 bits used as a
 * counter within the same millisecond (RFC 9562, method 1) and 62 random bits, so IDs
 * generated in sequence also sort in sequence.
 */
export function createUuidV7Generator(randomBytes: RandomBytes) {
  let lastTimestamp = -1;
  let counter = 0;

  return function createUuidV7(now: number) {
    let timestamp = Math.max(now, lastTimestamp);
    const bytes = randomBytes(16);
    if (timestamp === lastTimestamp) {
      counter += 1;
      if (counter > 0xf_ff) {
        timestamp += 1;
        counter = (bytes[6] ?? 0) & 0x07;
      }
    } else {
      counter = (((bytes[6] ?? 0) & 0x07) << 8) | (bytes[7] ?? 0);
    }
    lastTimestamp = timestamp;
    writeTimestamp(bytes, timestamp, 6);
    bytes[6] = 0x70 | (counter >> 8);
    bytes[7] = counter & 0xff;
    bytes[8] = ((bytes[8] ?? 0) & 0x3f) | 0x80;
    return formatUuid(bytes);
  };
}

const crockfordAlphabet = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";

function encodeCrockford(bytes: Uint8Array, characterCount: number) {
  let value = 0;
  let bitCount = 0;
  let output = "";
  const totalBits = characterCount * 5;
  const leadingBits = totalBits - bytes.length * 8;
  bitCount = leadingBits;
  for (const byte of bytes) {
    value = (value << 8) | byte;
    bitCount += 8;
    while (bitCount >= 5) {
      output += crockfordAlphabet.charAt((value >>> (bitCount - 5)) & 31);
      bitCount -= 5;
    }
    value &= (1 << bitCount) - 1;
  }
  return output;
}

function incrementBytes(bytes: Uint8Array) {
  for (let index = bytes.length - 1; index >= 0; index -= 1) {
    const next = (bytes[index] ?? 0) + 1;
    bytes[index] = next & 0xff;
    if (next <= 0xff) return true;
  }
  return false;
}

/**
 * Creates ULIDs: a 48-bit millisecond timestamp and 80 random bits in Crockford Base32. Within
 * the same millisecond the random part counts up by one, as the specification's monotonic
 * mode does.
 */
export function createUlidGenerator(randomBytes: RandomBytes) {
  let lastTimestamp = -1;
  let lastRandom: Uint8Array = new Uint8Array(10);

  return function createUlid(now: number) {
    let timestamp = Math.max(now, lastTimestamp);
    if (timestamp === lastTimestamp) {
      if (!incrementBytes(lastRandom)) {
        timestamp += 1;
        lastRandom = randomBytes(10);
      }
    } else {
      lastRandom = randomBytes(10);
    }
    lastTimestamp = timestamp;
    const time = new Uint8Array(6);
    writeTimestamp(time, timestamp, 6);
    return encodeCrockford(time, 10) + encodeCrockford(lastRandom, 16);
  };
}

/**
 * A Nano ID: `size` characters drawn uniformly from the alphabet. Random bytes are masked to
 * the next power of two and out-of-range values are rejected, so no character is favored.
 */
export function createNanoId(randomBytes: RandomBytes, alphabet: readonly string[], size: number) {
  const length = alphabet.length;
  const mask = (2 << (31 - Math.clz32((length - 1) | 1))) - 1;
  const step = Math.ceil((1.6 * mask * size) / length);
  let id = "";
  let count = 0;
  while (count < size) {
    for (const byte of randomBytes(step)) {
      const index = byte & mask;
      if (index < length) {
        id += alphabet[index] ?? "";
        count += 1;
        if (count === size) break;
      }
    }
  }
  return id;
}

export interface UuidFormat {
  braces: boolean;
  hyphens: boolean;
  uppercase: boolean;
}

/** Applies display options to a canonical lowercase UUID. */
export function formatUuidText(uuid: string, { braces, hyphens, uppercase }: UuidFormat) {
  const text = (hyphens ? uuid : uuid.replaceAll("-", "")).toLowerCase();
  const cased = uppercase ? text.toUpperCase() : text;
  return braces ? `{${cased}}` : cased;
}

export type UuidVariant = "ncs" | "rfc" | "microsoft" | "future";

export type IdInspection =
  | {
      kind: "uuid";
      canonical: string;
      special: "nil" | "max" | null;
      timestamp: number | null;
      variant: UuidVariant;
      version: number;
    }
  | { kind: "ulid"; canonical: string; timestamp: number };

const gregorianToUnixHundredNanoseconds = 122_192_928_000_000_000;

function readUuidTimestamp(hex: string, version: number) {
  if (version === 7) return Number.parseInt(hex.slice(0, 12), 16);
  if (version !== 1 && version !== 6) return null;
  const timeHex =
    version === 1
      ? hex.slice(13, 16) + hex.slice(8, 12) + hex.slice(0, 8)
      : hex.slice(0, 12) + hex.slice(13, 16);
  const hundredNanoseconds =
    Number.parseInt(timeHex.slice(0, 7), 16) * 2 ** 32 + Number.parseInt(timeHex.slice(7), 16);
  return Math.round((hundredNanoseconds - gregorianToUnixHundredNanoseconds) / 10_000);
}

function readVariant(nibble: number): UuidVariant {
  if (nibble < 8) return "ncs";
  if (nibble < 12) return "rfc";
  if (nibble < 14) return "microsoft";
  return "future";
}

function decodeUlidTime(ulid: string) {
  let timestamp = 0;
  for (const character of ulid.slice(0, 10)) {
    timestamp = timestamp * 32 + crockfordAlphabet.indexOf(character);
  }
  return timestamp;
}

/** Recognizes a UUID in any common spelling, or a ULID, and reads what it encodes. */
export function inspectId(text: string): IdInspection | null {
  const trimmed = text.trim();
  const uuidMatch =
    /^(?:urn:uuid:)?\{?([\da-f]{8})-?([\da-f]{4})-?([\da-f]{4})-?([\da-f]{4})-?([\da-f]{12})\}?$/i.exec(
      trimmed,
    );
  if (uuidMatch) {
    const hex = uuidMatch.slice(1).join("").toLowerCase();
    const version = Number.parseInt(hex.charAt(12), 16);
    let special: "nil" | "max" | null = null;
    if (/^0+$/.test(hex)) special = "nil";
    else if (/^f+$/.test(hex)) special = "max";
    return {
      kind: "uuid",
      canonical: formatUuid(
        Uint8Array.from(hex.match(/../g) ?? [], function parsePair(pair) {
          return Number.parseInt(pair, 16);
        }),
      ),
      special,
      timestamp: special ? null : readUuidTimestamp(hex, version),
      variant: readVariant(Number.parseInt(hex.charAt(16), 16)),
      version,
    };
  }
  const ulid = trimmed.toUpperCase();
  if (/^[0-7][\dA-HJKMNP-TV-Z]{25}$/.test(ulid)) {
    return { kind: "ulid", canonical: ulid, timestamp: decodeUlidTime(ulid) };
  }
  return null;
}
