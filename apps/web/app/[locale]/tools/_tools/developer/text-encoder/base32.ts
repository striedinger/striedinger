import { decodeUtf8, encodeUtf8, fail, succeed, type CodecResult } from "./codec-result";

export const base32Variants = ["rfc4648", "hex", "crockford"] as const;
export type Base32Variant = (typeof base32Variants)[number];

const alphabets: Readonly<Record<Base32Variant, string>> = {
  rfc4648: "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567",
  hex: "0123456789ABCDEFGHIJKLMNOPQRSTUV",
  crockford: "0123456789ABCDEFGHJKMNPQRSTVWXYZ",
};

/** Encodes bytes as Base32. Crockford's variant never pads. */
function encodeBase32Bytes(bytes: Uint8Array, variant: Base32Variant, padding: boolean) {
  const alphabet = alphabets[variant];
  let output = "";
  let buffer = 0;
  let bitCount = 0;
  for (const byte of bytes) {
    buffer = (buffer << 8) | byte;
    bitCount += 8;
    while (bitCount >= 5) {
      output += alphabet.charAt((buffer >>> (bitCount - 5)) & 31);
      bitCount -= 5;
    }
    buffer &= (1 << bitCount) - 1;
  }
  if (bitCount > 0) output += alphabet.charAt((buffer << (5 - bitCount)) & 31);
  if (padding && variant !== "crockford") {
    while (output.length % 8 !== 0) output += "=";
  }
  return output;
}

export function encodeBase32(text: string, variant: Base32Variant, padding: boolean) {
  return encodeBase32Bytes(encodeUtf8(text), variant, padding);
}

function normalizeCrockford(text: string) {
  return text.toUpperCase().replaceAll("-", "").replaceAll(/[IL]/g, "1").replaceAll("O", "0");
}

/** Decodes Base32 into bytes, ignoring whitespace, padding, and letter case. */
function decodeBase32Bytes(text: string, variant: Base32Variant) {
  const compact = text.replaceAll(/\s+/g, "").replace(/=+$/, "").toUpperCase();
  const source = variant === "crockford" ? normalizeCrockford(compact) : compact;
  const alphabet = alphabets[variant];
  const bytes: number[] = [];
  let buffer = 0;
  let bitCount = 0;
  for (const character of source) {
    const value = alphabet.indexOf(character);
    if (value < 0) return { ok: false as const, invalid: character };
    buffer = ((buffer << 5) | value) & 0xff_ff;
    bitCount += 5;
    if (bitCount >= 8) {
      bytes.push((buffer >>> (bitCount - 8)) & 0xff);
      bitCount -= 8;
    }
  }
  return { ok: true as const, bytes: Uint8Array.from(bytes) };
}

export function decodeBase32(text: string, variant: Base32Variant): CodecResult {
  const decoded = decodeBase32Bytes(text, variant);
  if (!decoded.ok) return fail("invalid-base32", decoded.invalid);
  return decoded.bytes.length === 0 ? succeed("") : decodeUtf8(decoded.bytes);
}
