export const barcodeFormats = ["code128", "code39", "ean13", "ean8", "upca", "itf14"] as const;

export type BarcodeFormat = (typeof barcodeFormats)[number];

export type BarcodeError =
  | "empty"
  | "invalidCharacters"
  | "digitsOnly"
  | "invalidLength"
  | "invalidCheckDigit"
  | "tooLong";

interface BarcodeTextSegment {
  /** First module under the text, or a negative offset for text outside the bars. */
  from: number;
  text: string;
  to: number;
}

export interface EncodedBarcode {
  /** Module ranges drawn taller, like the guard bars of EAN and UPC. */
  guards: readonly (readonly [start: number, end: number])[];
  /** One character per module: `1` for a bar, `0` for a space. */
  modules: string;
  textSegments: readonly BarcodeTextSegment[];
  /** The full value encoded, including any check digit. */
  value: string;
}

export type BarcodeResult =
  | { barcode: EncodedBarcode; ok: true }
  | { error: BarcodeError; ok: false };

const maximumInputLength = 80;

/** Encodes a value in a barcode symbology, computing or checking its check digit. */
export function encodeBarcode(
  format: BarcodeFormat,
  input: string,
  options: { code39CheckDigit: boolean },
): BarcodeResult {
  const value = input.trim();
  if (!value) return { ok: false, error: "empty" };
  if (value.length > maximumInputLength) return { ok: false, error: "tooLong" };
  switch (format) {
    case "code128":
      return encodeCode128(value);
    case "code39":
      return encodeCode39(value, options.code39CheckDigit);
    case "ean13":
      return encodeEan(value, 13);
    case "ean8":
      return encodeEan(value, 8);
    case "upca":
      return encodeUpcA(value);
    case "itf14":
      return encodeItf14(value);
  }
}

function widthsToModules(widths: string, startWithBar = true) {
  let modules = "";
  let isBar = startWithBar;
  for (const width of widths) {
    modules += (isBar ? "1" : "0").repeat(Number(width));
    isBar = !isBar;
  }
  return modules;
}

/** Bar and space widths of every Code 128 symbol value, 0–105, then the stop pattern. */
export const code128Patterns = [
  "212222",
  "222122",
  "222221",
  "121223",
  "121322",
  "131222",
  "122213",
  "122312",
  "132212",
  "221213",
  "221312",
  "231212",
  "112232",
  "122132",
  "122231",
  "113222",
  "123122",
  "123221",
  "223211",
  "221132",
  "221231",
  "213212",
  "223112",
  "312131",
  "311222",
  "321122",
  "321221",
  "312212",
  "322112",
  "322211",
  "212123",
  "212321",
  "232121",
  "111323",
  "131123",
  "131321",
  "112313",
  "132113",
  "132311",
  "211313",
  "231113",
  "231311",
  "112133",
  "112331",
  "132131",
  "113123",
  "113321",
  "133121",
  "313121",
  "211331",
  "231131",
  "213113",
  "213311",
  "213131",
  "311123",
  "311321",
  "331121",
  "312113",
  "312311",
  "332111",
  "314111",
  "221411",
  "431111",
  "111224",
  "111422",
  "121124",
  "121421",
  "141122",
  "141221",
  "112214",
  "112412",
  "122114",
  "122411",
  "142112",
  "142211",
  "241211",
  "221114",
  "413111",
  "241112",
  "134111",
  "111242",
  "121142",
  "121241",
  "114212",
  "124112",
  "124211",
  "411212",
  "421112",
  "421211",
  "212141",
  "214121",
  "412121",
  "111143",
  "111341",
  "131141",
  "114113",
  "114311",
  "411113",
  "411311",
  "113141",
  "114131",
  "311141",
  "411131",
  "211412",
  "211214",
  "211232",
  "2331112",
] as const;

const code128 = { codeC: 99, codeB: 100, codeA: 101, startA: 103, startB: 104, startC: 105 };

type Code128Set = "A" | "B" | "C";

function isOutsideAscii(character: string) {
  return (character.codePointAt(0) ?? 0) > 127;
}

function showControlAsSpace(character: string) {
  const code = character.codePointAt(0) ?? 0;
  return code < 32 || code === 127 ? " " : character;
}

function countDigits(text: string, from: number) {
  let count = 0;
  while (from + count < text.length && /\d/.test(text.charAt(from + count))) count += 1;
  return count;
}

function needsSetA(text: string, from: number) {
  for (let index = from; index < text.length; index += 1) {
    const code = text.codePointAt(index) ?? 0;
    if (code < 32) return true;
    if (code >= 96) return false;
  }
  return false;
}

/**
 * The Code 128 symbol values for text, switching between sets A, B, and C to keep the code
 * short, followed by the modulo 103 checksum. Returns `undefined` for characters outside ASCII.
 */
export function encodeCode128Values(text: string): number[] | undefined {
  if (Array.from(text).some(isOutsideAscii)) return undefined;
  const values: number[] = [];
  const leadingDigits = countDigits(text, 0);
  let set: Code128Set;
  if (leadingDigits >= 4 || (leadingDigits === text.length && leadingDigits % 2 === 0)) {
    set = "C";
    values.push(code128.startC);
  } else {
    set = needsSetA(text, 0) ? "A" : "B";
    values.push(set === "A" ? code128.startA : code128.startB);
  }

  let index = 0;
  while (index < text.length) {
    const digitRun = countDigits(text, index);
    if (set === "C") {
      if (digitRun >= 2) {
        values.push(Number(text.slice(index, index + 2)));
        index += 2;
        continue;
      }
      set = needsSetA(text, index) ? "A" : "B";
      values.push(set === "A" ? code128.codeA : code128.codeB);
      continue;
    }
    if ((digitRun >= 4 && index + digitRun === text.length) || digitRun >= 6) {
      if (digitRun % 2 === 1) {
        values.push((text.codePointAt(index) ?? 0) - 32);
        index += 1;
      }
      set = "C";
      values.push(code128.codeC);
      continue;
    }
    const code = text.codePointAt(index) ?? 0;
    if (set === "B" && code < 32) {
      set = "A";
      values.push(code128.codeA);
    } else if (set === "A" && code >= 96) {
      set = "B";
      values.push(code128.codeB);
    }
    values.push(set === "A" && code < 32 ? code + 64 : code - 32);
    index += 1;
  }

  const checksum = values.reduce(function addWeighted(sum, value, position) {
    return sum + value * Math.max(1, position);
  }, 0);
  values.push(checksum % 103);
  return values;
}

function encodeCode128(text: string): BarcodeResult {
  const values = encodeCode128Values(text);
  if (!values) return { ok: false, error: "invalidCharacters" };
  const modules =
    values
      .map(function patternFor(value) {
        return widthsToModules(code128Patterns[value] ?? "");
      })
      .join("") + widthsToModules(code128Patterns[106]);
  return {
    ok: true,
    barcode: {
      modules,
      guards: [],
      value: text,
      textSegments: [
        { text: Array.from(text).map(showControlAsSpace).join(""), from: 0, to: modules.length },
      ],
    },
  };
}

const code39Characters = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ-. $/+%";

/** Wide (1) and narrow (0) elements of each Code 39 character, alternating bar and space. */
const code39Patterns: Readonly<Record<string, string>> = {
  "0": "000110100",
  "1": "100100001",
  "2": "001100001",
  "3": "101100000",
  "4": "000110001",
  "5": "100110000",
  "6": "001110000",
  "7": "000100101",
  "8": "100100100",
  "9": "001100100",
  A: "100001001",
  B: "001001001",
  C: "101001000",
  D: "000011001",
  E: "100011000",
  F: "001011000",
  G: "000001101",
  H: "100001100",
  I: "001001100",
  J: "000011100",
  K: "100000011",
  L: "001000011",
  M: "101000010",
  N: "000010011",
  O: "100010010",
  P: "001010010",
  Q: "000000111",
  R: "100000110",
  S: "001000110",
  T: "000010110",
  U: "110000001",
  V: "011000001",
  W: "111000000",
  X: "010010001",
  Y: "110010000",
  Z: "011010000",
  "-": "010000101",
  ".": "110000100",
  " ": "011000100",
  "*": "010010100",
  $: "010101000",
  "/": "010100010",
  "+": "010001010",
  "%": "000101010",
};

function isOutsideCode39(character: string) {
  return !code39Characters.includes(character);
}

/** The Code 39 modulo 43 check character. */
export function getCode39CheckCharacter(text: string) {
  let sum = 0;
  for (const character of text) sum += code39Characters.indexOf(character);
  return code39Characters.charAt(sum % 43);
}

function encodeCode39(input: string, withCheckDigit: boolean): BarcodeResult {
  const text = input.toUpperCase();
  if (Array.from(text).some(isOutsideCode39)) {
    return { ok: false, error: "invalidCharacters" };
  }
  const value = withCheckDigit ? text + getCode39CheckCharacter(text) : text;
  const modules = Array.from(`*${value}*`)
    .map(function encodeCharacter(character) {
      const elements = code39Patterns[character] ?? "";
      return Array.from(elements)
        .map(function encodeElement(element, index) {
          return (index % 2 === 0 ? "1" : "0").repeat(element === "1" ? 3 : 1);
        })
        .join("");
    })
    .join("0");
  return {
    ok: true,
    barcode: {
      modules,
      guards: [],
      value,
      textSegments: [{ text: value, from: 0, to: modules.length }],
    },
  };
}

/** The GS1 check digit for EAN, UPC, and ITF-14 data digits. */
function getGs1CheckDigit(digits: string) {
  let sum = 0;
  for (const [index, digit] of Array.from(digits).toReversed().entries()) {
    sum += Number(digit) * (index % 2 === 0 ? 3 : 1);
  }
  return String((10 - (sum % 10)) % 10);
}

function completeGs1Digits(
  input: string,
  length: number,
): { ok: true; digits: string } | { ok: false; error: BarcodeError } {
  const digits = input.replaceAll(/[\s-]/g, "");
  if (!/^\d+$/.test(digits)) return { ok: false, error: "digitsOnly" };
  if (digits.length === length - 1) return { ok: true, digits: digits + getGs1CheckDigit(digits) };
  if (digits.length !== length) return { ok: false, error: "invalidLength" };
  return getGs1CheckDigit(digits.slice(0, -1)) === digits.slice(-1)
    ? { ok: true, digits }
    : { ok: false, error: "invalidCheckDigit" };
}

const eanLeftOdd = [
  "0001101",
  "0011001",
  "0010011",
  "0111101",
  "0100011",
  "0110001",
  "0101111",
  "0111011",
  "0110111",
  "0001011",
];
const eanParity = [
  "LLLLLL",
  "LLGLGG",
  "LLGGLG",
  "LLGGGL",
  "LGLLGG",
  "LGGLLG",
  "LGGGLL",
  "LGLGLG",
  "LGLGGL",
  "LGGLGL",
];

function invertBit(bit: string) {
  return bit === "1" ? "0" : "1";
}

function encodeEanDigit(digit: string, code: "L" | "G" | "R") {
  const left = eanLeftOdd[Number(digit)] ?? "";
  const right = Array.from(left).map(invertBit).join("");
  if (code === "L") return left;
  if (code === "R") return right;
  return Array.from(right).toReversed().join("");
}

function buildEanModules(leftDigits: string, rightDigits: string, parity: string) {
  const left = Array.from(leftDigits)
    .map(function encodeLeft(digit, index) {
      return encodeEanDigit(digit, parity.charAt(index) === "G" ? "G" : "L");
    })
    .join("");
  const right = Array.from(rightDigits)
    .map(function encodeRight(digit) {
      return encodeEanDigit(digit, "R");
    })
    .join("");
  return `101${left}01010${right}101`;
}

function getEanGuards(modules: string, half: number) {
  return [
    [0, 3],
    [3 + half, 8 + half],
    [modules.length - 3, modules.length],
  ] as const;
}

function encodeEan(input: string, length: 13 | 8): BarcodeResult {
  const completed = completeGs1Digits(input, length);
  if (!completed.ok) return completed;
  const { digits } = completed;
  if (length === 8) {
    const modules = buildEanModules(digits.slice(0, 4), digits.slice(4), "LLLL");
    return {
      ok: true,
      barcode: {
        modules,
        value: digits,
        guards: getEanGuards(modules, 28),
        textSegments: [
          { text: digits.slice(0, 4), from: 3, to: 31 },
          { text: digits.slice(4), from: 36, to: 64 },
        ],
      },
    };
  }
  const modules = buildEanModules(
    digits.slice(1, 7),
    digits.slice(7),
    eanParity[Number(digits.charAt(0))] ?? "",
  );
  return {
    ok: true,
    barcode: {
      modules,
      value: digits,
      guards: getEanGuards(modules, 42),
      textSegments: [
        { text: digits.charAt(0), from: -7, to: -1 },
        { text: digits.slice(1, 7), from: 3, to: 45 },
        { text: digits.slice(7), from: 50, to: 92 },
      ],
    },
  };
}

function encodeUpcA(input: string): BarcodeResult {
  const completed = completeGs1Digits(input, 12);
  if (!completed.ok) return completed;
  const { digits } = completed;
  const modules = buildEanModules(digits.slice(0, 6), digits.slice(6), "LLLLLL");
  return {
    ok: true,
    barcode: {
      modules,
      value: digits,
      guards: [
        [0, 10],
        [45, 50],
        [85, 95],
      ],
      textSegments: [
        { text: digits.charAt(0), from: -7, to: -1 },
        { text: digits.slice(1, 6), from: 10, to: 45 },
        { text: digits.slice(6, 11), from: 50, to: 85 },
        { text: digits.charAt(11), from: 96, to: 102 },
      ],
    },
  };
}

const interleavedPatterns = [
  "00110",
  "10001",
  "01001",
  "11000",
  "00101",
  "10100",
  "01100",
  "00011",
  "10010",
  "01010",
];

function encodeItf14(input: string): BarcodeResult {
  const completed = completeGs1Digits(input, 14);
  if (!completed.ok) return completed;
  const { digits } = completed;
  let modules = "1010";
  for (let index = 0; index < digits.length; index += 2) {
    const bars = interleavedPatterns[Number(digits.charAt(index))] ?? "";
    const spaces = interleavedPatterns[Number(digits.charAt(index + 1))] ?? "";
    for (let element = 0; element < 5; element += 1) {
      modules += "1".repeat(bars.charAt(element) === "1" ? 3 : 1);
      modules += "0".repeat(spaces.charAt(element) === "1" ? 3 : 1);
    }
  }
  modules += "11101";
  return {
    ok: true,
    barcode: {
      modules,
      value: digits,
      guards: [],
      textSegments: [{ text: digits, from: 0, to: modules.length }],
    },
  };
}
