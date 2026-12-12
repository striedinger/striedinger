import type { Base32Variant } from "./base32";
import type { ByteFormatOptions } from "./byte-codecs";
import type { EntityFormat } from "./html-entities";
import type { UnicodeEscapeFormat } from "./unicode-escapes";
import type { UrlVariant } from "./url-codec";

import { decodeBase32, encodeBase32 } from "./base32";
import { decodeBytes, encodeBytes } from "./byte-codecs";
import { succeed, type CodecResult } from "./codec-result";
import { decodeHtmlEntities, encodeHtmlEntities } from "./html-entities";
import { decodeMorse, encodeMorse } from "./morse-code";
import { decodeQuotedPrintable, encodeQuotedPrintable } from "./quoted-printable";
import { rot13, rot47 } from "./rot-ciphers";
import { escapeUnicode, fromCodePoints, toCodePoints, unescapeUnicode } from "./unicode-escapes";
import { decodeUrl, encodeUrl } from "./url-codec";

export const textSchemes = [
  "url",
  "html",
  "hex",
  "binary",
  "decimal",
  "octal",
  "unicode",
  "code-points",
  "base32",
  "rot13",
  "rot47",
  "morse",
  "quoted-printable",
] as const;

export type TextScheme = (typeof textSchemes)[number];

export type CodecDirection = "encode" | "decode";

export interface TextCodecOptions {
  readonly base32Padding: boolean;
  readonly base32Variant: Base32Variant;
  readonly bytes: ByteFormatOptions;
  readonly entityAllNonAscii: boolean;
  readonly entityFormat: EntityFormat;
  readonly unicodeEscapeAscii: boolean;
  readonly unicodeFormat: UnicodeEscapeFormat;
  readonly urlVariant: UrlVariant;
}

export const defaultTextCodecOptions: TextCodecOptions = {
  base32Padding: true,
  base32Variant: "rfc4648",
  bytes: { prefix: "none", separator: "space", uppercase: true },
  entityAllNonAscii: false,
  entityFormat: "named",
  unicodeEscapeAscii: false,
  unicodeFormat: "js",
  urlVariant: "component",
};

export function runTextCodec(
  text: string,
  scheme: TextScheme,
  direction: CodecDirection,
  options: TextCodecOptions,
): CodecResult {
  const isEncoding = direction === "encode";
  switch (scheme) {
    case "url":
      return isEncoding ? encodeUrl(text, options.urlVariant) : decodeUrl(text, options.urlVariant);
    case "html":
      return isEncoding
        ? succeed(encodeHtmlEntities(text, options.entityFormat, options.entityAllNonAscii))
        : decodeHtmlEntities(text);
    case "hex":
    case "binary":
    case "decimal":
    case "octal":
      return isEncoding
        ? succeed(encodeBytes(text, scheme, options.bytes))
        : decodeBytes(text, scheme);
    case "unicode":
      return isEncoding
        ? succeed(escapeUnicode(text, options.unicodeFormat, options.unicodeEscapeAscii))
        : unescapeUnicode(text);
    case "code-points":
      return isEncoding ? succeed(toCodePoints(text)) : fromCodePoints(text);
    case "base32":
      return isEncoding
        ? succeed(encodeBase32(text, options.base32Variant, options.base32Padding))
        : decodeBase32(text, options.base32Variant);
    case "rot13":
      return succeed(rot13(text));
    case "rot47":
      return succeed(rot47(text));
    case "morse":
      return isEncoding ? encodeMorse(text) : decodeMorse(text);
    case "quoted-printable":
      return isEncoding ? succeed(encodeQuotedPrintable(text)) : decodeQuotedPrintable(text);
    default:
      throw new RangeError("Unexpected scheme");
  }
}
