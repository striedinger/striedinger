import { hasText } from "../../../../../../lib/values";
const digitAlphabet = "0123456789abcdefghijklmnopqrstuvwxyz";

const basePrefixes: Readonly<Partial<Record<number, string>>> = { 2: "0b", 8: "0o", 16: "0x" };

const maximumDigits = 4_096;

export function parseInBase(text: string, base: number): bigint | undefined {
  let digits = text.trim().replaceAll(/[\s_]/gu, "").toLowerCase();
  let isNegative = false;
  if (digits.startsWith("-")) {
    isNegative = true;
    digits = digits.slice(1);
  } else if (digits.startsWith("+")) {
    digits = digits.slice(1);
  }
  const prefix = basePrefixes[base];
  if (hasText(prefix) && digits.startsWith(prefix)) digits = digits.slice(prefix.length);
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

export function formatInBase(value: bigint, base: number, uppercase = false) {
  const text = value.toString(base);
  return uppercase ? text.toUpperCase() : text;
}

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
  readonly binary: string;
  readonly hex: string;
  readonly signed: bigint;
  readonly unsigned: bigint;
}

export function toTwosComplement(
  value: bigint,
  bits: TwosComplementWidth,
):
  | {
      readonly binary: string;
      readonly hex: string;
      readonly signed: bigint;
      readonly unsigned: bigint;
    }
  | undefined {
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

export function fromText(text: string) {
  const bytes = new TextEncoder().encode(text.slice(0, maximumDigits / 2));
  let value = BigInt(0);
  for (const byte of bytes) value = (value << BigInt(8)) | BigInt(byte);
  return value;
}
