const invisibleCharacterNames = {
  0x09: "Tab",
  0x0d: "Carriage return",
  0xa0: "No-break space",
  0xad: "Soft hyphen",
  0x34f: "Format character",
  0x61c: "Directional formatting",
  0x115f: "Hangul filler",
  0x1160: "Hangul filler",
  0x180e: "Format character",
  0x2000: "Space character",
  0x2001: "Space character",
  0x2002: "En space",
  0x2003: "Em space",
  0x2004: "Space character",
  0x2005: "Space character",
  0x2006: "Space character",
  0x2007: "Figure space",
  0x2008: "Space character",
  0x2009: "Thin space",
  0x200a: "Hair space",
  0x200b: "Zero-width space",
  0x200c: "Zero-width non-joiner",
  0x200d: "Zero-width joiner",
  0x200e: "Left-to-right mark",
  0x200f: "Right-to-left mark",
  0x2028: "Line separator",
  0x2029: "Paragraph separator",
  0x202a: "Directional formatting",
  0x202b: "Directional formatting",
  0x202c: "Directional formatting",
  0x202d: "Directional formatting",
  0x202e: "Directional formatting",
  0x202f: "Narrow no-break space",
  0x205f: "Space character",
  0x2060: "Word joiner",
  0x2061: "Invisible operator",
  0x2062: "Invisible operator",
  0x2063: "Invisible operator",
  0x2064: "Invisible operator",
  0x2066: "Directional formatting",
  0x2067: "Directional formatting",
  0x2068: "Directional formatting",
  0x2069: "Directional formatting",
  0x3000: "Ideographic space",
  0x3164: "Hangul filler",
  0xfeff: "Byte order mark",
  0xffa0: "Hangul filler",
} as const;

export type InvisibleCharacterName =
  | (typeof invisibleCharacterNames)[keyof typeof invisibleCharacterNames]
  | "Control character"
  | "Variation selector"
  | "Tag character";

const shortLabels: Readonly<Record<number, string>> = {
  0xad: "SHY",
  0x200b: "ZWSP",
  0x200c: "ZWNJ",
  0x200d: "ZWJ",
  0x200e: "LRM",
  0x200f: "RLM",
  0x2028: "LS",
  0x2029: "PS",
  0x202f: "NNBSP",
  0x2060: "WJ",
  0xfeff: "BOM",
};

interface InvisibleCharacter {
  codePoint: number;
  /** One-based column, counted in code points. */
  column: number;
  /** Zero-based UTF-16 offset in the text. */
  index: number;
  /** One-based line number. */
  line: number;
  name: InvisibleCharacterName;
}

export type WhitespaceToken =
  | { kind: "text"; value: string }
  | { kind: "space" | "tab" | "nbsp"; trailing: boolean; value: string }
  | { kind: "invisible"; label: string; value: string }
  | { kind: "lineEnd"; value: "\n" | "\r\n" | "\r" };

export interface LineEndingCounts {
  cr: number;
  crlf: number;
  lf: number;
}

/** The invisible or unusual whitespace character's name, or undefined for ordinary text. */
function getInvisibleCharacterName(codePoint: number): InvisibleCharacterName | undefined {
  const known = (invisibleCharacterNames as Readonly<Record<number, InvisibleCharacterName>>)[
    codePoint
  ];
  if (known) return known;
  if (
    (codePoint >= 0xfe_00 && codePoint <= 0xfe_0f) ||
    (codePoint >= 0xe_01_00 && codePoint <= 0xe_01_ef)
  ) {
    return "Variation selector";
  }
  if (codePoint >= 0xe_00_00 && codePoint <= 0xe_00_7f) return "Tag character";
  if ((codePoint < 0x20 && codePoint !== 0x0a) || (codePoint >= 0x7f && codePoint < 0xa0)) {
    return "Control character";
  }
  return undefined;
}

/** Formats a code point as `U+XXXX`. */
export function formatCodePoint(codePoint: number) {
  return `U+${codePoint.toString(16).toUpperCase().padStart(4, "0")}`;
}

/** Lists every invisible or unusual whitespace character except ordinary spaces and line feeds. */
export function findInvisibleCharacters(text: string) {
  const found: InvisibleCharacter[] = [];
  let line = 1;
  let column = 1;
  let index = 0;
  for (const character of text) {
    const codePoint = character.codePointAt(0) ?? 0;
    const isCrlf = codePoint === 0x0d && text[index + 1] === "\n";
    const name = isCrlf ? undefined : getInvisibleCharacterName(codePoint);
    if (name) found.push({ codePoint, column, index, line, name });
    if (codePoint === 0x0a || (codePoint === 0x0d && !isCrlf)) {
      line += 1;
      column = 1;
    } else if (!isCrlf) {
      column += 1;
    }
    index += character.length;
  }
  return found;
}

/** Counts LF, CRLF, and lone CR line endings. */
export function countLineEndings(text: string): LineEndingCounts {
  const crlf = text.match(/\r\n/g)?.length ?? 0;
  return {
    cr: (text.match(/\r/g)?.length ?? 0) - crlf,
    crlf,
    lf: (text.match(/\n/g)?.length ?? 0) - crlf,
  };
}

/** Whether some lines indent with tabs and others with spaces, or a line mixes both. */
export function hasMixedIndentation(text: string) {
  let usesTabs = false;
  let usesSpaces = false;
  for (const line of text.split(/\r\n|\r|\n/)) {
    const indent = /^[ \t]*/.exec(line)?.[0] ?? "";
    if (indent.includes("\t")) usesTabs = true;
    if (indent.includes(" ")) usesSpaces = true;
    if (/^\t* +\t|^ +\t/.test(indent)) return true;
  }
  return usesTabs && usesSpaces;
}

/** Splits text into visible tokens, marking whitespace and flagging what trails each line. */
export function tokenizeWhitespace(text: string) {
  const tokens: WhitespaceToken[] = [];
  for (const [lineIndex, part] of text.split(/(\r\n|\r|\n)/).entries()) {
    if (lineIndex % 2 === 1) {
      tokens.push({ kind: "lineEnd", value: part as "\n" | "\r\n" | "\r" });
      continue;
    }
    const trailingStart = part.length - (/[ \t\u00A0]*$/.exec(part)?.[0].length ?? 0);
    let buffer = "";
    let offset = 0;
    for (const character of part) {
      const codePoint = character.codePointAt(0) ?? 0;
      const trailing = offset >= trailingStart;
      offset += character.length;
      let token: WhitespaceToken | undefined;
      if (character === " ") token = { kind: "space", trailing, value: character };
      else if (character === "\t") token = { kind: "tab", trailing, value: character };
      else if (codePoint === 0xa0) token = { kind: "nbsp", trailing, value: character };
      else if (getInvisibleCharacterName(codePoint)) {
        token = {
          kind: "invisible",
          label: shortLabels[codePoint] ?? formatCodePoint(codePoint),
          value: character,
        };
      }
      if (!token) {
        buffer += character;
        continue;
      }
      if (buffer) tokens.push({ kind: "text", value: buffer });
      buffer = "";
      tokens.push(token);
    }
    if (buffer) tokens.push({ kind: "text", value: buffer });
  }
  return tokens;
}

/** Removes zero-width, directional, and other invisible characters, keeping tabs and spaces. */
export function removeInvisibleCharacters(text: string) {
  return Array.from(text)
    .filter(function isVisible(character, index, characters) {
      const codePoint = character.codePointAt(0) ?? 0;
      if (codePoint === 0x09 || codePoint === 0x0d) return true;
      if (
        codePoint === 0x200d &&
        index > 0 &&
        /\p{Extended_Pictographic}/u.test(characters[index + 1] ?? "")
      ) {
        return true;
      }
      return (
        !getInvisibleCharacterName(codePoint) ||
        /[\u00A0\u2000-\u200A\u202F\u205F\u3000]/.test(character)
      );
    })
    .join("");
}

/** Replaces no-break and other typographic spaces with ordinary spaces. */
export function normalizeSpaces(text: string) {
  return text.replaceAll(/[\u00A0\u2000-\u200A\u202F\u205F\u3000]/g, " ");
}

/** Converts tabs to spaces, aligning to tab stops. */
export function convertTabsToSpaces(text: string, tabWidth: number) {
  return text
    .split(/(\r\n|\r|\n)/)
    .map(function expandLine(line) {
      let column = 0;
      return Array.from(line, function expandCharacter(character) {
        if (character !== "\t") {
          column += 1;
          return character;
        }
        const width = tabWidth - (column % tabWidth);
        column += width;
        return " ".repeat(width);
      }).join("");
    })
    .join("");
}

/** Converts each run of leading spaces to tabs, keeping leftover spaces. */
export function convertLeadingSpacesToTabs(text: string, tabWidth: number) {
  return text.replaceAll(/^[ \t]+/gm, function convertIndent(indent) {
    const width = convertTabsToSpaces(indent, tabWidth).length;
    return "\t".repeat(Math.floor(width / tabWidth)) + " ".repeat(width % tabWidth);
  });
}

/** Rewrites every line ending as LF or CRLF. */
export function normalizeLineEndings(text: string, ending: "\n" | "\r\n") {
  return text.replaceAll(/\r\n|\r|\n/g, ending);
}

/** Removes spaces and tabs at the end of every line. */
export function trimTrailingWhitespace(text: string) {
  return text.replaceAll(/[ \t\u00A0]+(?=\r\n|\r|\n|$)/g, "");
}
