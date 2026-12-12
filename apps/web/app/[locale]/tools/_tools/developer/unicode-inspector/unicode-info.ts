import { utf16Units } from "../../../../../../lib/utf16";
import { getUnicodeBlock } from "./unicode-blocks";

const generalCategories = [
  "Lu",
  "Ll",
  "Lt",
  "Lm",
  "Lo",
  "Mn",
  "Mc",
  "Me",
  "Nd",
  "Nl",
  "No",
  "Pc",
  "Pd",
  "Ps",
  "Pe",
  "Pi",
  "Pf",
  "Po",
  "Sm",
  "Sc",
  "Sk",
  "So",
  "Zs",
  "Zl",
  "Zp",
  "Cc",
  "Cf",
  "Cs",
  "Co",
  "Cn",
] as const;

export type GeneralCategory = (typeof generalCategories)[number];

const categoryPatterns = generalCategories.map(function createPattern(category) {
  return [category, new RegExp(`^\\p{gc=${category}}$`, "u")] as const;
});

const scripts = [
  ["Latin", "Latn"],
  ["Greek", "Grek"],
  ["Cyrillic", "Cyrl"],
  ["Armenian", "Armn"],
  ["Hebrew", "Hebr"],
  ["Arabic", "Arab"],
  ["Syriac", "Syrc"],
  ["Thaana", "Thaa"],
  ["Devanagari", "Deva"],
  ["Bengali", "Beng"],
  ["Gurmukhi", "Guru"],
  ["Gujarati", "Gujr"],
  ["Oriya", "Orya"],
  ["Tamil", "Taml"],
  ["Telugu", "Telu"],
  ["Kannada", "Knda"],
  ["Malayalam", "Mlym"],
  ["Sinhala", "Sinh"],
  ["Thai", "Thai"],
  ["Lao", "Laoo"],
  ["Tibetan", "Tibt"],
  ["Myanmar", "Mymr"],
  ["Georgian", "Geor"],
  ["Hangul", "Hang"],
  ["Ethiopic", "Ethi"],
  ["Cherokee", "Cher"],
  ["Canadian_Aboriginal", "Cans"],
  ["Ogham", "Ogam"],
  ["Runic", "Runr"],
  ["Khmer", "Khmr"],
  ["Mongolian", "Mong"],
  ["Hiragana", "Hira"],
  ["Katakana", "Kana"],
  ["Bopomofo", "Bopo"],
  ["Han", "Hani"],
  ["Yi", "Yiii"],
  ["Braille", "Brai"],
  ["Tifinagh", "Tfng"],
  ["Javanese", "Java"],
  ["Balinese", "Bali"],
  ["Tagalog", "Tglg"],
  ["Coptic", "Copt"],
  ["Gothic", "Goth"],
  ["Nko", "Nkoo"],
  ["Vai", "Vaii"],
  ["Adlam", "Adlm"],
  ["Common", "Zyyy"],
  ["Inherited", "Zinh"],
] as const;

const scriptPatterns = scripts.map(function createPattern([name, code]) {
  return [code, new RegExp(`^\\p{Script=${name}}$`, "u")] as const;
});

const lookalikes: Readonly<Record<string, string>> = {
  а: "a",
  е: "e",
  о: "o",
  р: "p",
  с: "c",
  у: "y",
  х: "x",
  і: "i",
  ј: "j",
  ѕ: "s",
  ԁ: "d",
  һ: "h",
  ԛ: "q",
  ԝ: "w",
  А: "A",
  В: "B",
  Е: "E",
  К: "K",
  М: "M",
  Н: "H",
  О: "O",
  Р: "P",
  С: "C",
  Т: "T",
  Х: "X",
  І: "I",
  Ј: "J",
  Ѕ: "S",
  Α: "A",
  Β: "B",
  Ε: "E",
  Ζ: "Z",
  Η: "H",
  Ι: "I",
  Κ: "K",
  Μ: "M",
  Ν: "N",
  Ο: "O",
  Ρ: "P",
  Τ: "T",
  Υ: "Y",
  Χ: "X",
  ο: "o",
  ν: "v",
  ι: "i",
  ı: "i",
  ɑ: "a",
  ɡ: "g",
  օ: "o",
  "‐": "-",
  "‑": "-",
  "‒": "-",
  "–": "-",
  "−": "-",
  "‘": "'",
  "’": "'",
  "“": '"',
  "”": '"',
  "⁄": "/",
  "∕": "/",
  " ": " ",
};

const bidiControls = new Set([
  0x61c, 0x200e, 0x200f, 0x202a, 0x202b, 0x202c, 0x202d, 0x202e, 0x2066, 0x2067, 0x2068, 0x2069,
]);

export type UnicodeFlag =
  | "whitespace"
  | "invisible"
  | "control"
  | "combining"
  | "emoji"
  | "bidi"
  | "private-use"
  | "unassigned"
  | "noncharacter"
  | "surrogate";

export interface CodePointInfo {
  readonly block: string | null;
  readonly category: GeneralCategory;
  readonly character: string;
  readonly codePoint: number;
  readonly confusableWith: string | null;
  readonly escapes: {
    readonly css: string;
    readonly html: string;
    readonly javascript: string;
    readonly url: string;
  };
  readonly flags: readonly UnicodeFlag[];
  readonly notation: string;
  readonly script: string | null;
  readonly utf16: readonly number[];
  readonly utf8: readonly number[];
}

function hex(value: number, width: number) {
  return value.toString(16).toUpperCase().padStart(width, "0");
}

function getCategory(character: string): GeneralCategory {
  for (const [category, pattern] of categoryPatterns) {
    if (pattern.test(character)) return category;
  }
  return "Cn";
}

function getScript(character: string) {
  for (const [code, pattern] of scriptPatterns) {
    if (pattern.test(character)) return code;
  }
  return null;
}

function getConfusable(character: string) {
  const listed = lookalikes[character];
  if (listed !== undefined) return listed;
  const folded = character.normalize("NFKC");
  return folded !== character && /^[ -~]+$/u.test(folded) ? folded : null;
}

function getFlags(character: string, codePoint: number, category: GeneralCategory) {
  const flags: UnicodeFlag[] = [];
  if (/^\p{White_Space}$/u.test(character)) flags.push("whitespace");
  if (
    category === "Cf" ||
    /^\p{Default_Ignorable_Code_Point}$/u.test(character) ||
    (category === "Zs" && codePoint !== 0x20)
  ) {
    flags.push("invisible");
  }
  if (category === "Cc") flags.push("control");
  if (category === "Mn" || category === "Mc" || category === "Me") flags.push("combining");
  if (/^\p{Extended_Pictographic}$/u.test(character)) flags.push("emoji");
  if (bidiControls.has(codePoint)) flags.push("bidi");
  if (category === "Co") flags.push("private-use");
  if (category === "Cn") {
    flags.push(
      (codePoint >= 0xfd_d0 && codePoint <= 0xfd_ef) || (codePoint & 0xff_fe) === 0xff_fe
        ? "noncharacter"
        : "unassigned",
    );
  }
  if (category === "Cs") flags.push("surrogate");
  return flags;
}

const utf8Encoder = new TextEncoder();

function describeCodePoint(character: string): CodePointInfo {
  const codePoint = character.codePointAt(0) ?? 0;
  const category = getCategory(character);
  const isSurrogate = category === "Cs";
  const utf16 = utf16Units(codePoint);
  return {
    block: getUnicodeBlock(codePoint),
    category,
    character,
    codePoint,
    confusableWith: getConfusable(character),
    escapes: {
      css: `\\${hex(codePoint, 1)}`,
      html: `&#x${hex(codePoint, 1)};`,
      javascript:
        codePoint > 0xff_ff
          ? `\\u{${hex(codePoint, 1)}}`
          : utf16
              .map(function escapeUnit(unit) {
                return `\\u${hex(unit, 4)}`;
              })
              .join(""),
      url: isSurrogate ? "" : encodeURIComponent(character),
    },
    flags: getFlags(character, codePoint, category),
    notation: `U+${hex(codePoint, 4)}`,
    script: getScript(character),
    utf16,
    utf8: isSurrogate ? [] : Array.from(utf8Encoder.encode(character)),
  };
}

interface GraphemeInfo {
  readonly codePoints: readonly CodePointInfo[];
  readonly text: string;
}

const graphemeSegmenter = new Intl.Segmenter(undefined, { granularity: "grapheme" });

export function inspectText(text: string, maximumCodePoints: number) {
  const graphemes: GraphemeInfo[] = [];
  let codePointCount = 0;
  let truncated = false;
  for (const { segment } of graphemeSegmenter.segment(text)) {
    const characters = Array.from(segment);
    if (codePointCount + characters.length > maximumCodePoints) {
      truncated = true;
      break;
    }
    codePointCount += characters.length;
    graphemes.push({
      text: segment,
      codePoints: characters.map(function mapDescribeCodePoint(entryValue) {
        return describeCodePoint(entryValue);
      }),
    });
  }
  return { graphemes, truncated };
}

export interface TextCounts {
  readonly codePoints: number;
  readonly graphemes: number;
  readonly utf16Units: number;
  readonly utf8Bytes: number;
}

export function countText(text: string): TextCounts {
  return {
    codePoints: Array.from(text).length,
    graphemes: Array.from(graphemeSegmenter.segment(text)).length,
    utf16Units: text.length,
    utf8Bytes: utf8Encoder.encode(text).length,
  };
}

export const normalizationForms = ["NFC", "NFD", "NFKC", "NFKD"] as const;
