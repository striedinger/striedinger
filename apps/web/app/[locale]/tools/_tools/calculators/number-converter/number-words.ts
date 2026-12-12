import type { NumberWordsLanguage } from "./number-words-types";

import { getNumberFormat } from "../../../../../../lib/intl-cache";
import { hasText } from "../../../../../../lib/values";
import { germanNumberWords } from "./number-words-de";
import { englishNumberWords } from "./number-words-en";
import { apocopateSpanish, spanishNumberWords } from "./number-words-es";
import { frenchNumberWords } from "./number-words-fr";
import { italianNumberWords } from "./number-words-it";
import { formalYen, japaneseNumberWords } from "./number-words-ja";
import { portugueseNumberWords } from "./number-words-pt";
import { chineseNumberWords, spellChinese } from "./number-words-zh";

export const wordsLanguages = ["en", "es", "de", "it", "fr", "pt", "zh", "ja"] as const;

export type WordsLanguage = (typeof wordsLanguages)[number];

const languages: Readonly<Record<WordsLanguage, NumberWordsLanguage>> = {
  en: englishNumberWords,
  es: spanishNumberWords,
  de: germanNumberWords,
  it: italianNumberWords,
  fr: frenchNumberWords,
  pt: portugueseNumberWords,
  zh: chineseNumberWords,
  ja: japaneseNumberWords,
};

const maxWordsValue = 999_999_999_999_999;

export type NumberWordsResult =
  | { readonly ok: true; readonly words: string }
  | { readonly ok: false; readonly error: "invalid" | "too-large" | "ordinal-unsupported" };

interface ParsedNumber {
  readonly decimals: string;
  readonly integer: number;
  readonly negative: boolean;
}

function parseNumber(text: string): ParsedNumber | "invalid" | "too-large" {
  const match = /^([+\-−]?)([\d\s,_']*)(?:\.(\d*))?$/u.exec(text.trim());
  const integerDigits = match?.[2]?.replaceAll(/[\s,_']/gu, "") ?? "";
  if (!match || (!integerDigits && !hasText(match[3]))) return "invalid";
  const normalized = integerDigits.replace(/^0+(?=\d)/u, "") || "0";
  if (normalized.length > 15) return "too-large";
  return {
    negative: match[1] === "-" || match[1] === "−",
    integer: Number(normalized),
    decimals: match[3] ?? "",
  };
}

export function numberToWords(
  text: string,
  language: WordsLanguage,
  isOrdinal: boolean,
): NumberWordsResult {
  const parsed = parseNumber(text);
  if (parsed === "invalid" || parsed === "too-large") return { ok: false, error: parsed };
  const spelling = languages[language];
  if (isOrdinal) {
    if (parsed.negative || parsed.decimals || parsed.integer < 1) {
      return { ok: false, error: "ordinal-unsupported" };
    }
    const words = spelling.ordinal(parsed.integer);
    return words === null ? { ok: false, error: "ordinal-unsupported" } : { ok: true, words };
  }
  const isCompact = language === "zh" || language === "ja";
  const separator = isCompact ? "" : " ";
  let words = spelling.cardinal(parsed.integer);
  if (parsed.decimals) {
    const decimalWords = parsed.decimals.split("").map(function spellDigit(digit) {
      return spelling.digit(Number(digit));
    });
    words += `${separator}${spelling.point}${separator}${decimalWords.join(separator)}`;
  }
  const isZero = parsed.integer === 0 && /^0*$/u.test(parsed.decimals);
  if (parsed.negative && !isZero) words = `${spelling.minus}${separator}${words}`;
  return { ok: true, words };
}

const chequeConjunctions: Readonly<Record<WordsLanguage, string>> = {
  en: "and",
  es: "con",
  de: "und",
  it: "e",
  fr: "et",
  pt: "e",
  zh: "又",
  ja: "と",
};

const millionPrepositions: Partial<Record<WordsLanguage, string>> = {
  es: "de",
  pt: "de",
  fr: "de",
  it: "di",
};

function capitalize(text: string) {
  return text.charAt(0).toLocaleUpperCase() + text.slice(1);
}

function currencyName(language: WordsLanguage, currency: string, amount: number) {
  return (
    getNumberFormat(language, {
      style: "currency",
      currency,
      currencyDisplay: "name",
      minimumFractionDigits: 0,
      maximumFractionDigits: 0,
    })
      .formatToParts(amount)
      .find(function isCurrencyPart<PartType extends Intl.NumberFormatPart>(
        part: Readonly<PartType>,
      ) {
        return part.type === "currency";
      })?.value ?? currency
  );
}

export function amountToChequeWords(
  text: string,
  language: WordsLanguage,
  currency: string,
): NumberWordsResult {
  const parsed = parseNumber(text);
  if (parsed === "invalid" || parsed === "too-large") return { ok: false, error: parsed };
  if (parsed.negative) return { ok: false, error: "invalid" };
  const cents = Math.round(Number(`0.${parsed.decimals || "0"}`) * 100);
  const integer = parsed.integer + (cents === 100 ? 1 : 0);
  const fraction = cents === 100 ? 0 : cents;
  if (integer > maxWordsValue) return { ok: false, error: "too-large" };
  if (language === "zh" && currency === "CNY") {
    const jiao = Math.floor(fraction / 10);
    const fen = fraction % 10;
    const financial = "零壹贰叁肆伍陆柒捌玖";
    let words = `人民币${spellChinese(integer, true)}元`;
    if (fraction === 0) words += "整";
    else {
      if (jiao) words += `${financial[jiao]}角`;
      else if (integer) words += "零";
      if (fen) words += `${financial[fen]}分`;
    }
    return { ok: true, words };
  }
  if (language === "ja" && currency === "JPY") return { ok: true, words: formalYen(integer) };
  let integerWords = languages[language].cardinal(integer);
  if (language === "es") integerWords = apocopateSpanish(integerWords);
  const preposition = millionPrepositions[language];
  if (hasText(preposition) && integer >= 1e6 && integer % 1e6 === 0)
    integerWords += ` ${preposition}`;
  const separator = language === "zh" || language === "ja" ? "" : " ";
  const centsText = `${String(fraction).padStart(2, "0")}/100`;
  return {
    ok: true,
    words: `${capitalize(integerWords)}${separator}${currencyName(language, currency, integer)} ${chequeConjunctions[language]} ${centsText}`,
  };
}
