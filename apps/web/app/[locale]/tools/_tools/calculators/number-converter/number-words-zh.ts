import type { NumberWordsLanguage } from "./number-words-types";

const digits = "零一二三四五六七八九";
const financialDigits = "零壹贰叁肆伍陆柒捌玖";
const smallUnits = ["", "十", "百", "千"];
const financialSmallUnits = ["", "拾", "佰", "仟"];
const groupUnits = ["", "万", "亿", "万亿"];

interface ChineseNumerals {
  digits: string;
  smallUnits: readonly string[];
}

function spellGroup(value: number, numerals: ChineseNumerals) {
  let text = "";
  let pendingZero = false;
  for (let position = 3; position >= 0; position -= 1) {
    const digit = Math.floor(value / 10 ** position) % 10;
    if (digit === 0) {
      if (text) pendingZero = true;
      continue;
    }
    if (pendingZero) text += numerals.digits[0];
    pendingZero = false;
    text += `${numerals.digits[digit]}${numerals.smallUnits[position]}`;
  }
  return text;
}

/** Spells an integer with Chinese numerals, in plain or financial (大写) characters. */
export function spellChinese(value: number, isFinancial = false) {
  const numerals = isFinancial
    ? { digits: financialDigits, smallUnits: financialSmallUnits }
    : { digits, smallUnits };
  if (value === 0) return numerals.digits[0] ?? "";
  const groups: number[] = [];
  let remaining = value;
  while (remaining > 0) {
    groups.push(remaining % 10_000);
    remaining = Math.floor(remaining / 10_000);
  }
  let text = "";
  let needsZero = false;
  for (let index = groups.length - 1; index >= 0; index -= 1) {
    const group = groups[index] ?? 0;
    if (group === 0) {
      if (text) needsZero = true;
      continue;
    }
    if (text && (needsZero || group < 1000)) text += numerals.digits[0];
    needsZero = false;
    text += spellGroup(group, numerals) + (groupUnits[index] ?? "");
  }
  return isFinancial ? text : text.replace(/^一十/, "十");
}

/** Mandarin Chinese: 一百二十三, 十万零一十, 第二十一. */
export const chineseNumberWords: NumberWordsLanguage = {
  cardinal: function cardinal(value) {
    return spellChinese(value);
  },
  ordinal: function ordinal(value) {
    return value < 1 ? null : `第${spellChinese(value)}`;
  },
  digit: function digitWord(digit) {
    return digits[digit] ?? "";
  },
  point: "点",
  minus: "负",
};
