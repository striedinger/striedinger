export const fancyStyleIds = [
  "bold",
  "italic",
  "boldItalic",
  "script",
  "boldScript",
  "fraktur",
  "boldFraktur",
  "doubleStruck",
  "monospace",
  "sans",
  "sansBold",
  "sansItalic",
  "sansBoldItalic",
  "circled",
  "negativeCircled",
  "squared",
  "negativeSquared",
  "parenthesized",
  "fullwidth",
  "smallCaps",
  "superscript",
  "subscript",
  "upsideDown",
  "strikethrough",
  "underline",
  "doubleUnderline",
  "overline",
  "slashed",
  "zalgo",
] as const;

export type FancyStyleId = (typeof fancyStyleIds)[number];

interface AlphanumericBlock {
  digits?: number;
  exceptions?: Readonly<Record<string, string>>;
  upper: number;
}

const mathBlocks: Partial<Record<FancyStyleId, AlphanumericBlock>> = {
  bold: { digits: 0x1_d7_ce, upper: 0x1_d4_00 },
  italic: { exceptions: { h: "ℎ" }, upper: 0x1_d4_34 },
  boldItalic: { upper: 0x1_d4_68 },
  script: {
    exceptions: {
      B: "ℬ",
      E: "ℰ",
      F: "ℱ",
      H: "ℋ",
      I: "ℐ",
      L: "ℒ",
      M: "ℳ",
      R: "ℛ",
      e: "ℯ",
      g: "ℊ",
      o: "ℴ",
    },
    upper: 0x1_d4_9c,
  },
  boldScript: { upper: 0x1_d4_d0 },
  fraktur: { exceptions: { C: "ℭ", H: "ℌ", I: "ℑ", R: "ℜ", Z: "ℨ" }, upper: 0x1_d5_04 },
  boldFraktur: { upper: 0x1_d5_6c },
  doubleStruck: {
    digits: 0x1_d7_d8,
    exceptions: { C: "ℂ", H: "ℍ", N: "ℕ", P: "ℙ", Q: "ℚ", R: "ℝ", Z: "ℤ" },
    upper: 0x1_d5_38,
  },
  sans: { digits: 0x1_d7_e2, upper: 0x1_d5_a0 },
  sansBold: { digits: 0x1_d7_ec, upper: 0x1_d5_d4 },
  sansItalic: { upper: 0x1_d6_08 },
  sansBoldItalic: { upper: 0x1_d6_3c },
  monospace: { digits: 0x1_d7_f6, upper: 0x1_d6_70 },
};

const combiningMarks: Partial<Record<FancyStyleId, string>> = {
  doubleUnderline: "\u0333",
  overline: "\u0305",
  slashed: "\u0338",
  strikethrough: "\u0336",
  underline: "\u0332",
};

/** Combining marks without precomposed letters, so removing them never touches real accents. */
const zalgoMarks = Array.from(
  "\u0316\u0317\u0318\u0319\u031C\u031D\u031E\u031F\u0320\u033A\u033B\u033C\u0346\u034A\u034B\u034C\u0350\u0351\u0352\u0357\u035B",
);

function buildMap(from: string, to: readonly string[]) {
  return new Map(
    Array.from(from, function pair(character, index) {
      return [character, to[index] ?? character] as const;
    }),
  );
}

const smallCapsMap = buildMap(
  "abcdefghijklmnopqrstuvwxyz",
  Array.from("ᴀʙᴄᴅᴇꜰɢʜɪᴊᴋʟᴍɴᴏᴘǫʀꜱᴛᴜᴠᴡxʏᴢ"),
);
const superscriptMap = buildMap(
  "abcdefghijklmnoprstuvwxyzABDEGHIJKLMNOPRTUVW0123456789+-=()",
  Array.from("ᵃᵇᶜᵈᵉᶠᵍʰⁱʲᵏˡᵐⁿᵒᵖʳˢᵗᵘᵛʷˣʸᶻᴬᴮᴰᴱᴳᴴᴵᴶᴷᴸᴹᴺᴼᴾᴿᵀᵁⱽᵂ⁰¹²³⁴⁵⁶⁷⁸⁹⁺⁻⁼⁽⁾"),
);
const subscriptMap = buildMap(
  "aehijklmnoprstuvx0123456789+-=()",
  Array.from("ₐₑₕᵢⱼₖₗₘₙₒₚᵣₛₜᵤᵥₓ₀₁₂₃₄₅₆₇₈₉₊₋₌₍₎"),
);
const flipMap = buildMap(
  "abcdefghijklmnopqrstuvwxyzABCDEFGJKLMPRTUVWY12345679.,'\"?!()[]{}<>&_",
  Array.from("ɐqɔpǝɟƃɥᴉɾʞlɯuodbɹsʇnʌʍxʎz∀ꓭƆᗡƎℲ⅁ſꓘ˥WԀꓤꓕ∩ΛM⅄ƖᄅƐㄣϛ9ㄥ6˙'‘„¿¡)(][}{><⅋‾"),
);

/** Characters that appear only in flipped text, so “to plain” can tell when to flip it back. */
const flipOnlyCharacters = /[ɐɔǝɟƃɥᴉɾʞɯɹʇʌʍʎ∀ꓭƆᗡƎℲ⅁ꓘ˥ԀꓤꓕΛ⅄ƖᄅƐㄣϛㄥ˙¿¡⅋‾]/u;

function mapCharacters(text: string, transform: (character: string) => string) {
  return Array.from(text, transform).join("");
}

function styleAlphanumeric(text: string, block: AlphanumericBlock) {
  return mapCharacters(text, function styleCharacter(character) {
    const exception = block.exceptions?.[character];
    if (exception) return exception;
    const code = character.codePointAt(0) ?? 0;
    if (code >= 65 && code <= 90) return String.fromCodePoint(block.upper + code - 65);
    if (code >= 97 && code <= 122) return String.fromCodePoint(block.upper + 26 + code - 97);
    if (code >= 48 && code <= 57 && block.digits !== undefined) {
      return String.fromCodePoint(block.digits + code - 48);
    }
    return character;
  });
}

function styleWithOffsets(
  text: string,
  upper: number | undefined,
  lower: number | undefined,
  digit: (digit: number) => string | undefined,
) {
  return mapCharacters(text, function styleCharacter(character) {
    const code = character.codePointAt(0) ?? 0;
    if (code >= 65 && code <= 90 && upper !== undefined)
      return String.fromCodePoint(upper + code - 65);
    if (code >= 97 && code <= 122) {
      if (lower !== undefined) return String.fromCodePoint(lower + code - 97);
      if (upper !== undefined) return String.fromCodePoint(upper + code - 97);
    }
    if (code >= 48 && code <= 57) return digit(code - 48) ?? character;
    return character;
  });
}

function addMark(text: string, mark: string) {
  return mapCharacters(text, function markCharacter(character) {
    return /\s/.test(character) ? character : character + mark;
  });
}

function toZalgo(text: string) {
  let position = 0;
  return mapCharacters(text, function decorate(character) {
    if (/\s/.test(character)) return character;
    position += 1;
    const first = zalgoMarks[(position * 7) % zalgoMarks.length] ?? "";
    const second = zalgoMarks[(position * 11 + 3) % zalgoMarks.length] ?? "";
    return character + first + (position % 2 === 0 ? second : "");
  });
}

/** Restyles text with Unicode lookalike characters or combining marks. */
export function applyFancyStyle(text: string, style: FancyStyleId) {
  const block = mathBlocks[style];
  if (block) return styleAlphanumeric(text, block);
  const mark = combiningMarks[style];
  if (mark) return addMark(text, mark);

  switch (style) {
    case "circled":
      return styleWithOffsets(text, 0x24_b6, 0x24_d0, function circledDigit(digit) {
        return digit === 0 ? "⓪" : String.fromCodePoint(0x24_5f + digit);
      });
    case "negativeCircled":
      return styleWithOffsets(text, 0x1_f1_50, undefined, function negativeDigit(digit) {
        return digit === 0 ? "⓿" : String.fromCodePoint(0x27_75 + digit);
      });
    case "squared":
      return styleWithOffsets(text, 0x1_f1_30, undefined, String);
    case "negativeSquared":
      return styleWithOffsets(text, 0x1_f1_70, undefined, String);
    case "parenthesized":
      return styleWithOffsets(text, 0x1_f1_10, 0x24_9c, function parenthesizedDigit(digit) {
        return digit === 0 ? "0" : String.fromCodePoint(0x24_73 + digit);
      });
    case "fullwidth":
      return mapCharacters(text, function widen(character) {
        const code = character.codePointAt(0) ?? 0;
        if (code === 32) return "\u3000";
        return code > 32 && code < 127 ? String.fromCodePoint(code + 0xfe_e0) : character;
      });
    case "smallCaps":
      return mapCharacters(text, function shrink(character) {
        return smallCapsMap.get(character.toLowerCase()) ?? character;
      });
    case "superscript":
      return mapCharacters(text, function raise(character) {
        return (
          superscriptMap.get(character) ?? superscriptMap.get(character.toLowerCase()) ?? character
        );
      });
    case "subscript":
      return mapCharacters(text, function lower(character) {
        return (
          subscriptMap.get(character) ?? subscriptMap.get(character.toLowerCase()) ?? character
        );
      });
    case "upsideDown":
      return Array.from(text, function flip(character) {
        return flipMap.get(character) ?? character;
      })
        .toReversed()
        .join("");
    case "zalgo":
      return toZalgo(text);
    case "bold":
    case "italic":
    case "boldItalic":
    case "script":
    case "boldScript":
    case "fraktur":
    case "boldFraktur":
    case "doubleStruck":
    case "monospace":
    case "sans":
    case "sansBold":
    case "sansItalic":
    case "sansBoldItalic":
    case "strikethrough":
    case "underline":
    case "doubleUnderline":
    case "overline":
    case "slashed":
      return text;
  }
}

function invertMap(map: ReadonlyMap<string, string>) {
  const inverted = new Map<string, string>();
  for (const [plain, styled] of map) {
    if (plain !== styled && !inverted.has(styled)) inverted.set(styled, plain);
  }
  return inverted;
}

const plainLookup = new Map<string, string>([
  ...invertMap(smallCapsMap),
  ...Array.from({ length: 26 }, function negativeLetters(_, index) {
    const letter = String.fromCodePoint(65 + index);
    return [
      [String.fromCodePoint(0x1_f1_50 + index), letter],
      [String.fromCodePoint(0x1_f1_70 + index), letter],
      [String.fromCodePoint(0x24_9c + index), String.fromCodePoint(97 + index)],
      [String.fromCodePoint(0x1_f1_10 + index), letter],
    ] as const;
  }).flat(),
  ...Array.from({ length: 9 }, function parenthesizedDigits(_, index) {
    return [
      [String.fromCodePoint(0x24_74 + index), String(index + 1)],
      [String.fromCodePoint(0x27_76 + index), String(index + 1)],
    ] as const;
  }).flat(),
  ["⓿", "0"],
]);
const unflipLookup = invertMap(flipMap);
const styleMarks = new RegExp(
  `[${[...Object.values(combiningMarks), ...zalgoMarks].join("")}]`,
  "gu",
);

/**
 * Turns styled text back into plain characters: lookalike letters, digits, small caps, and
 * flipped text are mapped back, and the combining marks that the styles add are removed.
 */
export function toPlainText(text: string) {
  const isFlipped = flipOnlyCharacters.test(text);
  const characters = Array.from(text.replaceAll(styleMarks, ""), function unstyle(character) {
    const plain = plainLookup.get(character) ?? character;
    return isFlipped ? (unflipLookup.get(plain) ?? plain) : plain;
  });
  return (isFlipped ? characters.toReversed() : characters)
    .join("")
    .normalize("NFKC")
    .replaceAll("\u3000", " ");
}
