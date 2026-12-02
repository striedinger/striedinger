import { randomBelow, type RandomSource } from "../../utilities/randomizer/secure-random";
import {
  bytesToBase32,
  bytesToBase64,
  bytesToBase64Url,
  bytesToHex,
} from "../shared/byte-encoding";

const secretFormats = ["hex", "base64", "base64url", "base32", "uuid", "alphabet"] as const;

export type SecretFormat = (typeof secretFormats)[number];

export const alphabetPresets = {
  alphanumeric: "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789",
  urlSafe: "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_",
  readable: "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789",
  lowercase: "abcdefghijklmnopqrstuvwxyz0123456789",
  digits: "0123456789",
  hex: "0123456789abcdef",
} as const;

export type AlphabetPreset = keyof typeof alphabetPresets;

/** Encodes random bytes in a text format. */
export function encodeSecret(bytes: Uint8Array, format: Exclude<SecretFormat, "alphabet">) {
  switch (format) {
    case "hex":
      return bytesToHex(bytes);
    case "base64":
      return bytesToBase64(bytes);
    case "base64url":
      return bytesToBase64Url(bytes);
    case "base32":
      return bytesToBase32(bytes);
    case "uuid":
      return formatUuid(bytes);
  }
}

/** Formats 16 bytes as a version 4 UUID, setting its version and variant bits. */
function formatUuid(bytes: Uint8Array) {
  const uuidBytes = new Uint8Array(16);
  uuidBytes.set(bytes.subarray(0, 16));
  uuidBytes[6] = ((uuidBytes[6] ?? 0) & 0x0f) | 0x40;
  uuidBytes[8] = ((uuidBytes[8] ?? 0) & 0x3f) | 0x80;
  const hex = bytesToHex(uuidBytes);
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

/** The distinct characters of an alphabet, in their first order. */
export function getUniqueCharacters(alphabet: string) {
  return [...new Set(alphabet)];
}

/** A string of uniformly random characters from an alphabet, without modulo bias. */
export function randomAlphabetString(alphabet: string, length: number, random?: RandomSource) {
  const characters = getUniqueCharacters(alphabet);
  if (characters.length < 2) return "";
  let result = "";
  for (let index = 0; index < length; index += 1) {
    result += characters[randomBelow(characters.length, random)] ?? "";
  }
  return result;
}

/** Normalizes an environment variable name to `UPPER_SNAKE_CASE`. */
export function toEnvironmentName(name: string) {
  const normalized = name
    .trim()
    .toUpperCase()
    .replaceAll(/[^A-Z\d_]+/g, "_")
    .replaceAll(/^_+|_+$/g, "");
  return /^\d/.test(normalized) ? `_${normalized}` : normalized || "SECRET";
}
