/** Bytes as two-digit uppercase hex, such as `0A`. */
export function toHexByte(byte: number) {
  return byte.toString(16).toUpperCase().padStart(2, "0");
}

/** An offset in hex, padded to at least eight digits. */
export function formatOffset(offset: number, digits = 8) {
  return offset.toString(16).toUpperCase().padStart(digits, "0");
}

/** The printable ASCII character for a byte, or a dot. */
export function toAsciiCharacter(byte: number) {
  return byte >= 0x20 && byte < 0x7f ? String.fromCodePoint(byte) : ".";
}

const copyFormats = ["hex", "c", "base64"] as const;

export type CopyFormat = (typeof copyFormats)[number];

/** Writes bytes as spaced hex, a C array, or Base64, for copying a selection. */
export function formatBytesAs(bytes: Uint8Array, copyFormat: CopyFormat) {
  switch (copyFormat) {
    case "hex":
      return Array.from(bytes, toHexByte).join(" ");
    case "c": {
      const lines: string[] = [];
      for (let index = 0; index < bytes.length; index += 12) {
        lines.push(
          `  ${Array.from(bytes.subarray(index, index + 12), function toLiteral(byte) {
            return `0x${toHexByte(byte)}`;
          }).join(", ")}`,
        );
      }
      return `unsigned char data[${bytes.length}] = {\n${lines.join(",\n")}\n};`;
    }
    case "base64":
      return toBase64(bytes);
  }
}

function toBase64(bytes: Uint8Array) {
  let binary = "";
  for (let index = 0; index < bytes.length; index += 0x8000) {
    binary += String.fromCodePoint(...bytes.subarray(index, index + 0x8000));
  }
  return btoa(binary);
}

/**
 * Parses a search for bytes: hex digits with optional spaces or `0x` prefixes, such as
 * `89 50 4E 47` or `0x8950`. Returns `null` when it is not whole bytes of hex.
 */
export function parseHexPattern(pattern: string): Uint8Array | null {
  const digits = pattern.replaceAll(/0x/gi, "").replaceAll(/[\s,]/g, "");
  if (digits === "" || digits.length % 2 !== 0 || !/^[\da-f]+$/i.test(digits)) return null;
  const result = new Uint8Array(digits.length / 2);
  for (let index = 0; index < result.length; index += 1) {
    result[index] = Number.parseInt(digits.slice(index * 2, index * 2 + 2), 16);
  }
  return result;
}

/** Parses an offset typed as decimal or as hex with a `0x` prefix or an `h` suffix. */
export function parseOffset(input: string): number | null {
  const trimmed = input.trim();
  const hexMatch = /^(?:0x([\da-f]+)|([\da-f]+)h)$/i.exec(trimmed);
  const hexDigits = hexMatch?.[1] ?? hexMatch?.[2];
  if (hexDigits) return Number.parseInt(hexDigits, 16);
  return /^\d+$/.test(trimmed) ? Number(trimmed) : null;
}

/** The first index at or after `from` where `needle` occurs in `haystack`, or -1. */
export function findBytes(haystack: Uint8Array, needle: Uint8Array, from = 0) {
  const first = needle[0];
  if (first === undefined) return -1;
  const last = haystack.length - needle.length;
  for (
    let index = haystack.indexOf(first, from);
    index !== -1 && index <= last;
    index = haystack.indexOf(first, index + 1)
  ) {
    let matches = true;
    for (let offset = 1; offset < needle.length; offset += 1) {
      if (haystack[index + offset] !== needle[offset]) {
        matches = false;
        break;
      }
    }
    if (matches) return index;
  }
  return -1;
}
