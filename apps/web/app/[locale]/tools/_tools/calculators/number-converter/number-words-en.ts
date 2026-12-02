import type { NumberWordsLanguage } from "./number-words-types";

const ones = [
  "zero",
  "one",
  "two",
  "three",
  "four",
  "five",
  "six",
  "seven",
  "eight",
  "nine",
  "ten",
  "eleven",
  "twelve",
  "thirteen",
  "fourteen",
  "fifteen",
  "sixteen",
  "seventeen",
  "eighteen",
  "nineteen",
];
const tens = ["", "", "twenty", "thirty", "forty", "fifty", "sixty", "seventy", "eighty", "ninety"];
const scales = ["", "thousand", "million", "billion", "trillion"];

function belowThousand(value: number) {
  const hundreds = Math.floor(value / 100);
  const rest = value % 100;
  const parts: string[] = [];
  if (hundreds > 0) parts.push(`${ones[hundreds]} hundred`);
  if (rest > 0) {
    parts.push(
      rest < 20
        ? (ones[rest] ?? "")
        : `${tens[Math.floor(rest / 10)]}${rest % 10 ? `-${ones[rest % 10]}` : ""}`,
    );
  }
  return parts.join(" ");
}

function cardinal(value: number) {
  if (value === 0) return "zero";
  const parts: string[] = [];
  let remaining = value;
  for (let scale = 0; remaining > 0; scale += 1) {
    const group = remaining % 1000;
    if (group > 0) parts.unshift(`${belowThousand(group)}${scale ? ` ${scales[scale]}` : ""}`);
    remaining = Math.floor(remaining / 1000);
  }
  return parts.join(" ");
}

const irregularOrdinals: Readonly<Record<string, string>> = {
  one: "first",
  two: "second",
  three: "third",
  five: "fifth",
  eight: "eighth",
  nine: "ninth",
  twelve: "twelfth",
};

function ordinal(value: number) {
  return cardinal(value).replace(/[a-z]+$/, function ordinalWord(word) {
    if (irregularOrdinals[word]) return irregularOrdinals[word];
    return word.endsWith("y") ? `${word.slice(0, -1)}ieth` : `${word}th`;
  });
}

/** American English: “one hundred twenty-three”, “twenty-first”. */
export const englishNumberWords: NumberWordsLanguage = {
  cardinal,
  ordinal,
  digit: function digitWord(digit) {
    return ones[digit] ?? "";
  },
  point: "point",
  minus: "minus",
};
