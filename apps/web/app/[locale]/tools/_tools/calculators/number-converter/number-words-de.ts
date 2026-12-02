import type { NumberWordsLanguage } from "./number-words-types";

const units = [
  "null",
  "eins",
  "zwei",
  "drei",
  "vier",
  "fünf",
  "sechs",
  "sieben",
  "acht",
  "neun",
  "zehn",
  "elf",
  "zwölf",
  "dreizehn",
  "vierzehn",
  "fünfzehn",
  "sechzehn",
  "siebzehn",
  "achtzehn",
  "neunzehn",
];
const tens = [
  "",
  "",
  "zwanzig",
  "dreißig",
  "vierzig",
  "fünfzig",
  "sechzig",
  "siebzig",
  "achtzig",
  "neunzig",
];

/** “ein” is the form inside compounds, as in einhundert and einundzwanzig. */
function unitInCompound(value: number) {
  return value === 1 ? "ein" : (units[value] ?? "");
}

function belowHundred(value: number) {
  if (value < 20) return units[value] ?? "";
  const unit = value % 10;
  const ten = tens[Math.floor(value / 10)] ?? "";
  return unit ? `${unitInCompound(unit)}und${ten}` : ten;
}

function belowThousand(value: number) {
  const hundred = Math.floor(value / 100);
  const rest = value % 100;
  return `${hundred ? `${unitInCompound(hundred)}hundert` : ""}${rest ? belowHundred(rest) : ""}`;
}

function belowMillion(value: number) {
  const thousands = Math.floor(value / 1000);
  const rest = value % 1000;
  return `${thousands ? `${belowThousand(thousands).replace(/eins$/, "ein")}tausend` : ""}${rest ? belowThousand(rest) : ""}`;
}

function scaled(value: number, singular: string, plural: string) {
  return value === 1
    ? `eine ${singular}`
    : `${belowMillion(value).replace(/eins$/, "ein")} ${plural}`;
}

function cardinal(value: number) {
  if (value === 0) return "null";
  const billions = Math.floor(value / 1e12);
  const milliards = Math.floor((value % 1e12) / 1e9);
  const millions = Math.floor((value % 1e9) / 1e6);
  const rest = value % 1e6;
  return [
    billions ? scaled(billions, "Billion", "Billionen") : "",
    milliards ? scaled(milliards, "Milliarde", "Milliarden") : "",
    millions ? scaled(millions, "Million", "Millionen") : "",
    rest ? belowMillion(rest) : "",
  ]
    .filter(Boolean)
    .join(" ");
}

function ordinal(value: number) {
  if (value < 1 || value >= 1e6) return null;
  const words = cardinal(value);
  const lastTwoDigits = value % 100;
  if (lastTwoDigits === 0 || lastTwoDigits >= 20) return `${words}ste`;
  if (words.endsWith("eins")) return `${words.slice(0, -4)}erste`;
  if (words.endsWith("drei")) return `${words.slice(0, -4)}dritte`;
  if (words.endsWith("sieben")) return `${words.slice(0, -6)}siebte`;
  if (words.endsWith("acht")) return `${words}e`;
  return `${words}te`;
}

/** German, one word below a million: “einhundertdreiundzwanzig”, “einundzwanzigste”. */
export const germanNumberWords: NumberWordsLanguage = {
  cardinal,
  ordinal,
  digit: function digitWord(digit) {
    return units[digit] ?? "";
  },
  point: "Komma",
  minus: "minus",
};
