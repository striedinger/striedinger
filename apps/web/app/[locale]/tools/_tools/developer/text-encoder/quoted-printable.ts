import { decodeUtf8, encodeUtf8, fail, type CodecResult } from "./codec-result";

const maximumLineLength = 76;

function isLiteralByte(byte: number) {
  return (byte >= 33 && byte <= 126 && byte !== 61) || byte === 32 || byte === 9;
}

function escapeByte(byte: number) {
  return `=${byte.toString(16).toUpperCase().padStart(2, "0")}`;
}

/** Encodes text as quoted-printable UTF-8 (RFC 2045), keeping lines within 76 characters. */
export function encodeQuotedPrintable(text: string) {
  return text
    .split(/\r?\n/)
    .map(function encodeLine(line) {
      const bytes = encodeUtf8(line);
      const tokens = Array.from(bytes, function encodeByte(byte, index) {
        const isTrailingSpace = (byte === 32 || byte === 9) && index === bytes.length - 1;
        return isLiteralByte(byte) && !isTrailingSpace
          ? String.fromCodePoint(byte)
          : escapeByte(byte);
      });
      let output = "";
      let lineLength = 0;
      for (const token of tokens) {
        if (lineLength + token.length > maximumLineLength - 1) {
          output += "=\r\n";
          lineLength = 0;
        }
        output += token;
        lineLength += token.length;
      }
      return output;
    })
    .join("\r\n");
}

/** Decodes quoted-printable text, joining soft line breaks. */
export function decodeQuotedPrintable(text: string): CodecResult {
  const source = text.replaceAll(/=[ \t]*\r?\n/g, "");
  const bytes: number[] = [];
  for (let index = 0; index < source.length; index += 1) {
    const character = source.charAt(index);
    if (character === "=") {
      const digits = source.slice(index + 1, index + 3);
      if (!/^[\da-f]{2}$/i.test(digits)) return fail("invalid-quoted-printable", `=${digits}`);
      bytes.push(Number.parseInt(digits, 16));
      index += 2;
    } else {
      const codePoint = source.codePointAt(index) ?? 0;
      const characterText = String.fromCodePoint(codePoint);
      bytes.push(...encodeUtf8(characterText));
      index += characterText.length - 1;
    }
  }
  return decodeUtf8(Uint8Array.from(bytes));
}
