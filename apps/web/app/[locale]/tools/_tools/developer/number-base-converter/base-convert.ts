const digitAlphabet = "0123456789abcdefghijklmnopqrstuvwxyz";

const basePrefixes: Readonly<Partial<Record<number, string>>> = { 2: "0b", 8: "0o", 16: "0x" };

/** The longest input accepted, so a pasted file cannot stall the page. */
const maximumDigits = 4_096;

/**
 * Reads an integer written in a base from 2 to 36. Spaces, underscores, a sign, and the
 * base's usual prefix (`0b`, `0o`, `0x`) are allowed. Returns `undefined` for invalid input.
 */
export function parseInBase(text: string, base: number) {
  let digits = text.trim().replaceAll(/[\s_]/g, "").toLowerCase();
  let isNegative = false;
  if (digits.startsWith("-")) {
    isNegative = true;
    digits = digits.slice(1);
  } else if (digits.startsWith("+")) {
    digits = digits.slice(1);
  }
  const prefix = basePrefixes[base];
  if (prefix && digits.startsWith(prefix)) digits = digits.slice(prefix.length);
  if (!digits || digits.length > maximumDigits) return undefined;
  const bigBase = BigInt(base);
  let value = BigInt(0);
  for (const digit of digits) {
    const digitValue = digitAlphabet.indexOf(digit);
    if (digitValue < 0 || digitValue >= base) return undefined;
    value = value * bigBase + BigInt(digitValue);
  }
  return isNegative ? -value : value;
}

/** Writes an integer in a base from 2 to 36, with uppercase letters when asked. */
export function formatInBase(value: bigint, base: number, uppercase = false) {
  const text = value.toString(base);
  return uppercase ? text.toUpperCase() : text;
}

/** Separates digits into groups counted from the right, such as `1010 1111`. */
export function groupDigits(text: string, groupSize: number) {
  if (groupSize <= 0) return text;
  const sign = text.startsWith("-") ? "-" : "";
  const digits = sign ? text.slice(1) : text;
  const groups: string[] = [];
  for (let end = digits.length; end > 0; end -= groupSize) {
    groups.unshift(digits.slice(Math.max(0, end - groupSize), end));
  }
  return sign + groups.join(" ");
}

export const twosComplementWidths = [8, 16, 32, 64] as const;

export type TwosComplementWidth = (typeof twosComplementWidths)[number];

interface TwosComplementView {
  binary: string;
  hex: string;
  signed: bigint;
  unsigned: bigint;
}

/**
 * Shows how an integer is stored in a fixed number of bits. Negative values use two's
 * complement; values that do not fit, signed or unsigned, return `undefined`.
 */
export function toTwosComplement(value: bigint, bits: TwosComplementWidth) {
  const width = BigInt(bits);
  const modulus = BigInt(1) << width;
  const minimum = -(modulus >> BigInt(1));
  if (value < minimum || value >= modulus) return undefined;
  const unsigned = value < BigInt(0) ? modulus + value : value;
  const signed = unsigned >= modulus >> BigInt(1) ? unsigned - modulus : unsigned;
  return {
    binary: unsigned.toString(2).padStart(bits, "0"),
    hex: unsigned
      .toString(16)
      .toUpperCase()
      .padStart(bits / 4, "0"),
    signed,
    unsigned,
  } satisfies TwosComplementView;
}

/**
 * Reads a non-negative integer's bytes, most significant first, as ASCII text. Bytes outside
 * the printable range show as a middle dot.
 */
export function toAsciiText(value: bigint) {
  if (value <= BigInt(0)) return "";
  let hex = value.toString(16);
  if (hex.length % 2 === 1) hex = `0${hex}`;
  let text = "";
  for (let index = 0; index < hex.length && text.length < 512; index += 2) {
    const byte = Number.parseInt(hex.slice(index, index + 2), 16);
    text += byte >= 0x20 && byte < 0x7f ? String.fromCodePoint(byte) : "·";
  }
  return text;
}

/** Turns text into the integer whose bytes are its UTF-8 encoding. */
export function fromText(text: string) {
  const bytes = new TextEncoder().encode(text.slice(0, maximumDigits / 2));
  let value = BigInt(0);
  for (const byte of bytes) value = (value << BigInt(8)) | BigInt(byte);
  return value;
}
