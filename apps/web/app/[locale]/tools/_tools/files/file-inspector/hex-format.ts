import { hasText } from "../../../../../../lib/values";
export function toHexByte(byte: number) {
  return byte.toString(16).toUpperCase().padStart(2, "0");
}

export function formatOffset(offset: number, digits = 8) {
  return offset.toString(16).toUpperCase().padStart(digits, "0");
}

export function toAsciiCharacter(byte: number) {
  return byte >= 0x20 && byte < 0x7f ? String.fromCodePoint(byte) : ".";
}

const copyFormats = ["hex", "c", "base64"] as const;

export type CopyFormat = (typeof copyFormats)[number];

export function formatBytesAs(bytes: Readonly<Uint8Array>, copyFormat: CopyFormat) {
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
    default:
      throw new RangeError("Unexpected copyFormat");
  }
}

function toBase64(bytes: Readonly<Uint8Array>) {
  let binary = "";
  for (let index = 0; index < bytes.length; index += 0x8000) {
    binary += String.fromCodePoint(...bytes.subarray(index, index + 0x8000));
  }
  return btoa(binary);
}

export function parseHexPattern(pattern: string): Uint8Array | null {
  const digits = pattern.replaceAll(/0x/giu, "").replaceAll(/[\s,]/gu, "");
  if (digits === "" || digits.length % 2 !== 0 || !/^[\da-f]+$/iu.test(digits)) return null;
  const result = new Uint8Array(digits.length / 2);
  for (let index = 0; index < result.length; index += 1) {
    result[index] = Number.parseInt(digits.slice(index * 2, index * 2 + 2), 16);
  }
  return result;
}

export function parseOffset(input: string): number | null {
  const trimmed = input.trim();
  const hexMatch = /^(?:0x([\da-f]+)|([\da-f]+)h)$/iu.exec(trimmed);
  const hexDigits = hexMatch?.[1] ?? hexMatch?.[2];
  if (hasText(hexDigits)) return Number.parseInt(hexDigits, 16);
  return /^\d+$/u.test(trimmed) ? Number(trimmed) : null;
}

export function findBytes(haystack: Readonly<Uint8Array>, needle: Readonly<Uint8Array>, from = 0) {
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
