import { fail, succeed, type CodecResult } from "./codec-result";

export const unicodeEscapeFormats = ["js", "es6", "hex", "css", "html", "python"] as const;
export type UnicodeEscapeFormat = (typeof unicodeEscapeFormats)[number];

function hex(value: number, width: number) {
  return value.toString(16).toUpperCase().padStart(width, "0");
}

function escapeCodePoint(codePoint: number, format: UnicodeEscapeFormat): string {
  switch (format) {
    case "js": {
      const character = String.fromCodePoint(codePoint);
      let escaped = "";
      for (let index = 0; index < character.length; index += 1) {
        // oxlint-disable-next-line unicorn/prefer-code-point -- JavaScript escapes name UTF-16 code units, not code points.
        escaped += `\\u${hex(character.charCodeAt(index), 4)}`;
      }
      return escaped;
    }
    case "es6":
      return `\\u{${hex(codePoint, 1)}}`;
    case "hex":
      return codePoint <= 0xff ? `\\x${hex(codePoint, 2)}` : escapeCodePoint(codePoint, "es6");
    case "css":
      return `\\${hex(codePoint, 1)} `;
    case "html":
      return `&#x${hex(codePoint, 1)};`;
    case "python":
      return codePoint <= 0xff_ff ? `\\u${hex(codePoint, 4)}` : `\\U${hex(codePoint, 8)}`;
  }
}

/** Escapes characters in a language's syntax; ASCII stays readable unless `escapeAscii` is set. */
export function escapeUnicode(text: string, format: UnicodeEscapeFormat, escapeAscii: boolean) {
  let output = "";
  for (const character of text) {
    const codePoint = character.codePointAt(0) ?? 0;
    const isPrintableAscii = codePoint >= 0x20 && codePoint < 0x7f;
    output +=
      isPrintableAscii && !escapeAscii && character !== "\\"
        ? character
        : escapeCodePoint(codePoint, format);
  }
  return output;
}

const escapePattern =
  /\\u\{([\da-f]{1,6})\}|\\u([\da-f]{4})|\\U([\da-f]{8})|\\x([\da-f]{2})|&#x([\da-f]{1,6});|&#(\d{1,7});|\\([\da-f]{1,6}) ?|\\(.)/gi;

/** Reads every escape style this tool writes, joining UTF-16 surrogate pairs. */
export function unescapeUnicode(text: string): CodecResult {
  const units: number[] = [];
  let output = "";
  let lastIndex = 0;
  let invalid: string | undefined;

  function flushUnits() {
    if (units.length > 0) {
      output += String.fromCodePoint(...units);
      units.length = 0;
    }
  }

  for (const match of text.matchAll(escapePattern)) {
    if (match.index > lastIndex) {
      flushUnits();
      output += text.slice(lastIndex, match.index);
    }
    lastIndex = match.index + match[0].length;
    const [, braced, utf16, long, byte, htmlHex, htmlDecimal, css, literal] = match;
    if (utf16 !== undefined) {
      units.push(Number.parseInt(utf16, 16));
      continue;
    }
    flushUnits();
    if (literal !== undefined) {
      const simpleEscapes: Readonly<Record<string, string>> = {
        n: "\n",
        r: "\r",
        t: "\t",
        "0": "\0",
        "\\": "\\",
        '"': '"',
        "'": "'",
      };
      const replacement = simpleEscapes[literal];
      if (replacement === undefined) {
        invalid ??= match[0];
        output += match[0];
      } else {
        output += replacement;
      }
      continue;
    }
    const digits = braced ?? long ?? byte ?? htmlHex ?? css;
    const codePoint = digits === undefined ? Number(htmlDecimal) : Number.parseInt(digits, 16);
    if (codePoint > 0x10_ff_ff) {
      invalid ??= match[0];
      output += match[0];
      continue;
    }
    output += String.fromCodePoint(codePoint);
  }
  flushUnits();
  output += text.slice(lastIndex);
  return invalid === undefined ? succeed(output) : fail("invalid-escape", invalid);
}

/** Lists code points as `U+0048 U+0069`. */
export function toCodePoints(text: string) {
  return Array.from(text, function formatCodePoint(character) {
    return `U+${hex(character.codePointAt(0) ?? 0, 4)}`;
  }).join(" ");
}

/** Reads `U+0048`, `0x48`, or bare hex code points separated by spaces or commas. */
export function fromCodePoints(text: string): CodecResult {
  const tokens = text.split(/[\s,;]+/).filter(Boolean);
  let output = "";
  for (const token of tokens) {
    const digits = token.replace(/^(?:U\+|0x|\\u)/i, "");
    if (!/^[\da-f]{1,6}$/i.test(digits)) return fail("invalid-code-point", token);
    const codePoint = Number.parseInt(digits, 16);
    if (codePoint > 0x10_ff_ff) return fail("invalid-code-point", token);
    output += String.fromCodePoint(codePoint);
  }
  return succeed(output);
}
