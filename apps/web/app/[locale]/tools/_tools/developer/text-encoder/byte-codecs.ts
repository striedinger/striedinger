import { decodeUtf8, encodeUtf8, fail, type CodecResult } from "./codec-result";

export const byteSeparators = ["space", "none", "comma", "colon", "newline"] as const;
export type ByteSeparator = (typeof byteSeparators)[number];

export const hexPrefixes = ["none", "0x", "\\x", "%"] as const;
type HexPrefix = (typeof hexPrefixes)[number];

const byteRadixes = ["hex", "binary", "decimal", "octal"] as const;
export type ByteRadix = (typeof byteRadixes)[number];

export interface ByteFormatOptions {
  prefix: HexPrefix;
  separator: ByteSeparator;
  uppercase: boolean;
}

const separatorText: Readonly<Record<ByteSeparator, string>> = {
  space: " ",
  none: "",
  comma: ", ",
  colon: ":",
  newline: "\n",
};

const radixSettings = {
  hex: { radix: 16, width: 2, error: "invalid-hex" },
  binary: { radix: 2, width: 8, error: "invalid-binary" },
  decimal: { radix: 10, width: 0, error: "invalid-decimal" },
  octal: { radix: 8, width: 0, error: "invalid-octal" },
} as const;

/** Writes the UTF-8 bytes of text in a radix, such as `48 69` for “Hi” in hex. */
export function encodeBytes(text: string, radix: ByteRadix, options: ByteFormatOptions) {
  const { radix: base, width } = radixSettings[radix];
  const prefix = radix === "hex" && options.prefix !== "none" ? options.prefix : "";
  const separator =
    radix !== "hex" && radix !== "binary" && options.separator === "none"
      ? " "
      : separatorText[options.separator];
  return Array.from(encodeUtf8(text), function formatByte(byte) {
    const digits = byte.toString(base).padStart(width, "0");
    return prefix + (options.uppercase ? digits.toUpperCase() : digits);
  }).join(separator);
}

function splitFixedWidth(digits: string, width: number) {
  const groups: string[] = [];
  for (let index = 0; index < digits.length; index += width) {
    groups.push(digits.slice(index, index + width));
  }
  return groups;
}

/** Reads bytes written in a radix, tolerating prefixes and any separators, as UTF-8 text. */
export function decodeBytes(text: string, radix: ByteRadix): CodecResult {
  const { radix: base, width, error } = radixSettings[radix];
  const cleaned =
    radix === "hex"
      ? text.replaceAll(/0x|\\x|%|\\u00|&#x|;/gi, " ")
      : text.replaceAll(/0[bo]/gi, " ");
  const tokens = cleaned.split(/[\s,:;|-]+/).filter(Boolean);
  if (tokens.length === 0) return { ok: true, value: "" };

  const groups: string[] = [];
  for (const token of tokens) {
    if (width > 0 && token.length > width) {
      if (token.length % width !== 0) return fail(error, token);
      groups.push(...splitFixedWidth(token, width));
    } else {
      groups.push(token);
    }
  }
  const digitPattern = { 16: /^[\da-f]+$/i, 2: /^[01]+$/, 10: /^\d+$/, 8: /^[0-7]+$/ }[base];
  const bytes = new Uint8Array(groups.length);
  for (const [index, group] of groups.entries()) {
    if (!digitPattern.test(group)) return fail(error, group);
    const value = Number.parseInt(group, base);
    if (value > 255) return fail(error, group);
    bytes[index] = value;
  }
  return decodeUtf8(bytes);
}
