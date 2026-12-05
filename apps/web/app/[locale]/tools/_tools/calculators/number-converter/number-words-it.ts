import type { NumberWordsLanguage } from "./number-words-types";

const units = [
  "zero",
  "uno",
  "due",
  "tre",
  "quattro",
  "cinque",
  "sei",
  "sette",
  "otto",
  "nove",
  "dieci",
  "undici",
  "dodici",
  "tredici",
  "quattordici",
  "quindici",
  "sedici",
  "diciassette",
  "diciotto",
  "diciannove",
];
const tens = [
  "",
  "",
  "venti",
  "trenta",
  "quaranta",
  "cinquanta",
  "sessanta",
  "settanta",
  "ottanta",
  "novanta",
];

function belowHundred(value: number) {
  if (value < 20) return units[value] ?? "";
  const ten = tens[Math.floor(value / 10)] ?? "";
  const unit = value % 10;
  if (unit === 0) return ten;
  const unitWord = units[unit] ?? "";
  return unit === 1 || unit === 8 ? ten.slice(0, -1) + unitWord : ten + unitWord;
}

function belowThousand(value: number) {
  const hundred = Math.floor(value / 100);
  const rest = value % 100;
  const prefix = hundred === 0 ? "" : hundred === 1 ? "cento" : `${units[hundred]}cento`;
  if (rest === 0) return prefix;
  const restWord = belowHundred(rest);
  return prefix && restWord.startsWith("o") ? prefix.slice(0, -1) + restWord : prefix + restWord;
}

function belowMillion(value: number) {
  const thousands = Math.floor(value / 1000);
  const rest = value % 1000;
  const prefix =
    thousands === 0
      ? ""
      : thousands === 1
        ? "mille"
        : `${dropFinalUno(belowThousand(thousands))}mila`;
  return prefix + (rest ? belowThousand(rest) : "");
}

function scaled(value: number, singular: string, plural: string) {
  return value === 1
    ? `un ${singular}`
    : `${dropFinalUno(accentFinalTre(belowMillion(value)))} ${plural}`;
}

/** “uno” loses its vowel before a noun: ventunmila, ventun milioni. */
function dropFinalUno(words: string) {
  return words.length > 3 ? words.replace(/uno$/, "un") : words;
}

/** Compounds ending in “tre” take an accent: ventitré, centotré. */
function accentFinalTre(words: string) {
  return words.length > 3 ? words.replace(/tre$/, "tré") : words;
}

function cardinal(value: number) {
  if (value === 0) return "zero";
  const billions = Math.floor(value / 1e12);
  const milliards = Math.floor((value % 1e12) / 1e9);
  const millions = Math.floor((value % 1e9) / 1e6);
  const rest = value % 1e6;
  return [
    billions ? scaled(billions, "bilione", "bilioni") : "",
    milliards ? scaled(milliards, "miliardo", "miliardi") : "",
    millions ? scaled(millions, "milione", "milioni") : "",
    rest ? accentFinalTre(belowMillion(rest)) : "",
  ]
    .filter(Boolean)
    .join(" ");
}

const firstOrdinals = [
  "",
  "primo",
  "secondo",
  "terzo",
  "quarto",
  "quinto",
  "sesto",
  "settimo",
  "ottavo",
  "nono",
  "decimo",
];

function ordinal(value: number) {
  if (value < 1 || value >= 1e6) return null;
  const small = firstOrdinals[value];
  if (small) return small;
  const words = cardinal(value);
  if (words.endsWith("tré")) return `${words.slice(0, -1)}eesimo`;
  if (words.endsWith("sei")) return `${words}esimo`;
  if (words.endsWith("mila")) return `${words.slice(0, -4)}millesimo`;
  return `${words.slice(0, -1)}esimo`;
}

/** Italian, written as one word below a million: “centoventitré”, “duemila”, “ventunesimo”. */
export const italianNumberWords: NumberWordsLanguage = {
  cardinal,
  ordinal,
  digit: function digitWord(digit) {
    return units[digit] ?? "";
  },
  point: "virgola",
  minus: "meno",
};
