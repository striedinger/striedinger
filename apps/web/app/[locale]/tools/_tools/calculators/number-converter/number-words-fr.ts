import type { NumberWordsLanguage } from "./number-words-types";

const units = [
  "zéro",
  "un",
  "deux",
  "trois",
  "quatre",
  "cinq",
  "six",
  "sept",
  "huit",
  "neuf",
  "dix",
  "onze",
  "douze",
  "treize",
  "quatorze",
  "quinze",
  "seize",
  "dix-sept",
  "dix-huit",
  "dix-neuf",
];
const tens = ["", "", "vingt", "trente", "quarante", "cinquante", "soixante"];

/**
 * Spells 0–99. `isFinal` is false before “mille”, where quatre-vingts drops its plural s.
 */
function belowHundred(value: number, isFinal: boolean): string {
  if (value < 20) return units[value] ?? "";
  if (value < 70) {
    const unit = value % 10;
    const ten = tens[Math.floor(value / 10)] ?? "";
    if (unit === 0) return ten;
    return unit === 1 ? `${ten} et un` : `${ten}-${units[unit]}`;
  }
  if (value < 80)
    return value === 71 ? "soixante et onze" : `soixante-${belowHundred(value - 60, isFinal)}`;
  if (value === 80) return isFinal ? "quatre-vingts" : "quatre-vingt";
  return `quatre-vingt-${belowHundred(value - 80, isFinal)}`;
}

function belowThousand(value: number, isFinal: boolean) {
  const hundred = Math.floor(value / 100);
  const rest = value % 100;
  let prefix = "";
  if (hundred === 1) prefix = "cent";
  else if (hundred > 1) prefix = `${units[hundred]} cent${rest === 0 && isFinal ? "s" : ""}`;
  return [prefix, rest ? belowHundred(rest, isFinal) : ""].filter(Boolean).join(" ");
}

function belowMillion(value: number, isFinal: boolean) {
  const thousands = Math.floor(value / 1000);
  const rest = value % 1000;
  const prefix =
    thousands === 0 ? "" : thousands === 1 ? "mille" : `${belowThousand(thousands, false)} mille`;
  return [prefix, rest ? belowThousand(rest, isFinal) : ""].filter(Boolean).join(" ");
}

function scaled(value: number, singular: string, plural: string) {
  return value === 1 ? `un ${singular}` : `${belowMillion(value, true)} ${plural}`;
}

function cardinal(value: number) {
  if (value === 0) return "zéro";
  const billions = Math.floor(value / 1e12);
  const milliards = Math.floor((value % 1e12) / 1e9);
  const millions = Math.floor((value % 1e9) / 1e6);
  const rest = value % 1e6;
  return [
    billions ? scaled(billions, "billion", "billions") : "",
    milliards ? scaled(milliards, "milliard", "milliards") : "",
    millions ? scaled(millions, "million", "millions") : "",
    rest ? belowMillion(rest, true) : "",
  ]
    .filter(Boolean)
    .join(" ");
}

function ordinal(value: number) {
  if (value < 1) return null;
  if (value === 1) return "premier";
  return cardinal(value).replace(/[a-zéè]+$/, function ordinalWord(word) {
    const singular = /^(?:cents|vingts|millions|milliards|billions)$/.test(word)
      ? word.slice(0, -1)
      : word;
    if (singular === "cinq") return "cinquième";
    if (singular === "neuf") return "neuvième";
    if (singular.endsWith("e")) return `${singular.slice(0, -1)}ième`;
    return `${singular}ième`;
  });
}

/** French with traditional spelling: “cent vingt-trois”, “quatre-vingts”, “vingt et unième”. */
export const frenchNumberWords: NumberWordsLanguage = {
  cardinal,
  ordinal,
  digit: function digitWord(digit) {
    return units[digit] ?? "";
  },
  point: "virgule",
  minus: "moins",
};
