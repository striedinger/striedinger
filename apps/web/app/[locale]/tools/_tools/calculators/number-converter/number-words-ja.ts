import type { NumberWordsLanguage } from "./number-words-types";

const digits = "零一二三四五六七八九";
const groupUnits = ["", "万", "億", "兆"];

function spellGroup(value: number, isLowestGroup: boolean) {
  const thousands = Math.floor(value / 1000);
  const hundreds = Math.floor(value / 100) % 10;
  const tens = Math.floor(value / 10) % 10;
  const ones = value % 10;
  let text = "";
  if (thousands) text += `${thousands === 1 && isLowestGroup ? "" : digits[thousands]}千`;
  if (hundreds) text += `${hundreds === 1 ? "" : digits[hundreds]}百`;
  if (tens) text += `${tens === 1 ? "" : digits[tens]}十`;
  if (ones) text += digits[ones];
  return text;
}

function spellJapanese(value: number) {
  if (value === 0) return "零";
  let text = "";
  let remaining = value;
  for (let index = 0; remaining > 0; index += 1) {
    const group = remaining % 10_000;
    if (group) text = spellGroup(group, index === 0) + (groupUnits[index] ?? "") + text;
    remaining = Math.floor(remaining / 10_000);
  }
  return text;
}

const formalDigits: Readonly<Record<string, string>> = {
  一: "壱",
  二: "弐",
  三: "参",
  十: "拾",
  万: "萬",
};

export function formalYen(value: number) {
  const withOnes = spellJapanese(value).replaceAll(/(?<![一二三四五六七八九])([十百千])/gu, "一$1");
  return `金${withOnes.replaceAll(/[一二三十万]/gu, function formalize(character) {
    return formalDigits[character] ?? character;
  })}円也`;
}

export const japaneseNumberWords: NumberWordsLanguage = {
  cardinal: spellJapanese,
  ordinal: function ordinal(value) {
    return value < 1 ? null : `第${spellJapanese(value)}`;
  },
  digit: function digitWord(digit) {
    return digits[digit] ?? "";
  },
  point: "点",
  minus: "マイナス",
};
