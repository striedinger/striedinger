const standardAlphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
const urlSafeAlphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
const asciiDecoder = new TextDecoder();

export interface Base64Options {
  padding: boolean;
  urlSafe: boolean;
}

function alphabetCodes(alphabet: string) {
  return Uint8Array.from(alphabet, function toCode(character) {
    return character.codePointAt(0) ?? 0;
  });
}

const standardCodes = alphabetCodes(standardAlphabet);
const urlSafeCodes = alphabetCodes(urlSafeAlphabet);
const paddingCode = 61;

/**
 * Encodes bytes as Base64 (RFC 4648), or as Base64url with `urlSafe`. Encode large inputs in
 * slices whose length is a multiple of 3 and join the results.
 */
export function encodeBase64(bytes: Uint8Array, { padding, urlSafe }: Base64Options) {
  const codes = urlSafe ? urlSafeCodes : standardCodes;
  const output = new Uint8Array(Math.ceil(bytes.length / 3) * 4);
  let outputIndex = 0;
  let index = 0;
  for (; index + 2 < bytes.length; index += 3) {
    const triple =
      ((bytes[index] ?? 0) << 16) | ((bytes[index + 1] ?? 0) << 8) | (bytes[index + 2] ?? 0);
    output[outputIndex++] = codes[(triple >>> 18) & 63] ?? 0;
    output[outputIndex++] = codes[(triple >>> 12) & 63] ?? 0;
    output[outputIndex++] = codes[(triple >>> 6) & 63] ?? 0;
    output[outputIndex++] = codes[triple & 63] ?? 0;
  }
  const remaining = bytes.length - index;
  if (remaining > 0) {
    const first = bytes[index] ?? 0;
    const second = remaining === 2 ? (bytes[index + 1] ?? 0) : 0;
    const pair = (first << 16) | (second << 8);
    output[outputIndex++] = codes[(pair >>> 18) & 63] ?? 0;
    output[outputIndex++] = codes[(pair >>> 12) & 63] ?? 0;
    if (remaining === 2) output[outputIndex++] = codes[(pair >>> 6) & 63] ?? 0;
    if (padding) {
      output[outputIndex++] = paddingCode;
      if (remaining === 1) output[outputIndex++] = paddingCode;
    }
  }
  return asciiDecoder.decode(output.subarray(0, outputIndex));
}

/** Breaks Base64 into lines of a fixed length, such as 76 characters for MIME. */
export function wrapLines(text: string, lineLength: number) {
  const lines: string[] = [];
  for (let index = 0; index < text.length; index += lineLength) {
    lines.push(text.slice(index, index + lineLength));
  }
  return lines.join("\n");
}

const decodeTable = new Int16Array(128).fill(-1);
for (const [index, character] of Array.from(standardAlphabet).entries()) {
  decodeTable[character.codePointAt(0) ?? 0] = index;
}
decodeTable[45] = 62;
decodeTable[95] = 63;

export type Base64DecodeResult =
  | { ok: true; bytes: Uint8Array }
  | { ok: false; reason: "invalid-character"; character: string; position: number }
  | { ok: false; reason: "invalid-length" };

/**
 * Decodes standard or URL-safe Base64, ignoring whitespace and tolerating missing padding.
 * Positions in errors count from 1 in the original text.
 */
export function decodeBase64(text: string): Base64DecodeResult {
  const values: number[] = [];
  let paddingSeen = false;
  for (let index = 0; index < text.length; index += 1) {
    // oxlint-disable-next-line unicorn/prefer-code-point -- Base64 is ASCII; any other unit is reported as invalid.
    const code = text.charCodeAt(index);
    if (code === 32 || code === 9 || code === 10 || code === 13) continue;
    if (code === paddingCode) {
      paddingSeen = true;
      continue;
    }
    const value = code < 128 ? (decodeTable[code] ?? -1) : -1;
    if (value < 0 || paddingSeen) {
      return {
        ok: false,
        reason: "invalid-character",
        character: String.fromCodePoint(text.codePointAt(index) ?? code),
        position: index + 1,
      };
    }
    values.push(value);
  }
  if (values.length % 4 === 1) return { ok: false, reason: "invalid-length" };

  const bytes = new Uint8Array(Math.floor((values.length * 3) / 4));
  let byteIndex = 0;
  for (let index = 0; index < values.length; index += 4) {
    const chunk =
      ((values[index] ?? 0) << 18) |
      ((values[index + 1] ?? 0) << 12) |
      ((values[index + 2] ?? 0) << 6) |
      (values[index + 3] ?? 0);
    const available = Math.min(4, values.length - index);
    bytes[byteIndex++] = (chunk >>> 16) & 255;
    if (available > 2) bytes[byteIndex++] = (chunk >>> 8) & 255;
    if (available > 3) bytes[byteIndex++] = chunk & 255;
  }
  return { ok: true, bytes };
}

export interface ParsedDataUrl {
  base64: string;
  mimeType: string;
}

/** Splits a `data:` URL into its media type and Base64 payload; plain Base64 returns null. */
export function parseDataUrl(text: string): ParsedDataUrl | null {
  const match = /^\s*data:([^,;]*)((?:;[^,;]*)*?);base64,/i.exec(text);
  if (!match) return null;
  return {
    mimeType: match[1]?.trim() ? match[1] : "application/octet-stream",
    base64: text.slice(match[0].length),
  };
}
