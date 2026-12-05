const romanSymbols: readonly (readonly [number, string])[] = [
  [1000, "M"],
  [900, "CM"],
  [500, "D"],
  [400, "CD"],
  [100, "C"],
  [90, "XC"],
  [50, "L"],
  [40, "XL"],
  [10, "X"],
  [9, "IX"],
  [5, "V"],
  [4, "IV"],
  [1, "I"],
];

const overline = "̅";

function toStandardRoman(value: number) {
  let remaining = value;
  let text = "";
  for (const [amount, symbol] of romanSymbols) {
    while (remaining >= amount) {
      text += symbol;
      remaining -= amount;
    }
  }
  return text;
}

/** The largest number written with a single vinculum (an overline multiplies by 1,000). */
const maxVinculumValue = 3_999_999;

/**
 * Writes 1–3,999 in standard Roman numerals and up to 3,999,999 with a vinculum: thousands
 * of 4,000 and more are drawn with an overline, as in V̅ for 5,000.
 */
export function toRoman(value: number) {
  if (!Number.isInteger(value) || value < 1 || value > maxVinculumValue) return null;
  if (value < 4000) return toStandardRoman(value);
  const thousands = toStandardRoman(Math.floor(value / 1000))
    .split("")
    .map(function addOverline(symbol) {
      return symbol + overline;
    })
    .join("");
  return thousands + toStandardRoman(value % 1000);
}

const standardRomanPattern = /^M{0,3}(?:CM|CD|D?C{0,3})(?:XC|XL|L?X{0,3})(?:IX|IV|V?I{0,3})$/;

/** Reads a standard Roman numeral (1–3,999), rejecting non-canonical forms such as IIII or VX. */
export function fromRoman(text: string) {
  const numeral = text.trim().toUpperCase();
  if (!numeral || !standardRomanPattern.test(numeral)) return null;
  let total = 0;
  let index = 0;
  for (const [amount, symbol] of romanSymbols) {
    while (numeral.startsWith(symbol, index)) {
      total += amount;
      index += symbol.length;
    }
  }
  return total;
}
