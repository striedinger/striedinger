import { describe, expect, it } from "vitest";

import { amountToChequeWords, numberToWords, type WordsLanguage } from "./number-words";

function words(text: string, language: WordsLanguage, isOrdinal = false) {
  const result = numberToWords(text, language, isOrdinal);
  return result.ok ? result.words : result.error;
}

function cheque(text: string, language: WordsLanguage, currency: string) {
  const result = amountToChequeWords(text, language, currency);
  return result.ok ? result.words : result.error;
}

describe("English", function () {
  it("spells cardinals", function () {
    expect(words("0", "en")).toBe("zero");
    expect(words("13", "en")).toBe("thirteen");
    expect(words("123", "en")).toBe("one hundred twenty-three");
    expect(words("1,000,001", "en")).toBe("one million one");
    expect(words("999999999999999", "en")).toBe(
      "nine hundred ninety-nine trillion nine hundred ninety-nine billion nine hundred ninety-nine million nine hundred ninety-nine thousand nine hundred ninety-nine",
    );
  });

  it("spells negatives, decimals, and ordinals", function () {
    expect(words("-3.14", "en")).toBe("minus three point one four");
    expect(words("1", "en", true)).toBe("first");
    expect(words("12", "en", true)).toBe("twelfth");
    expect(words("21", "en", true)).toBe("twenty-first");
    expect(words("40", "en", true)).toBe("fortieth");
    expect(words("103", "en", true)).toBe("one hundred third");
    expect(words("1000", "en", true)).toBe("one thousandth");
  });

  it("rejects invalid and oversized input", function () {
    expect(words("12a", "en")).toBe("invalid");
    expect(words("1000000000000000", "en")).toBe("too-large");
    expect(words("2.5", "en", true)).toBe("ordinal-unsupported");
  });
});

describe("Spanish", function () {
  it("spells cardinals with apocope and the long scale", function () {
    expect(words("1", "es")).toBe("uno");
    expect(words("16", "es")).toBe("dieciséis");
    expect(words("21", "es")).toBe("veintiuno");
    expect(words("31", "es")).toBe("treinta y uno");
    expect(words("100", "es")).toBe("cien");
    expect(words("101", "es")).toBe("ciento uno");
    expect(words("555", "es")).toBe("quinientos cincuenta y cinco");
    expect(words("1000", "es")).toBe("mil");
    expect(words("21000", "es")).toBe("veintiún mil");
    expect(words("1000000", "es")).toBe("un millón");
    expect(words("2000000", "es")).toBe("dos millones");
    expect(words("1000000000", "es")).toBe("mil millones");
    expect(words("1000000000000", "es")).toBe("un billón");
  });

  it("spells ordinals", function () {
    expect(words("1", "es", true)).toBe("primero");
    expect(words("11", "es", true)).toBe("undécimo");
    expect(words("23", "es", true)).toBe("vigésimo tercero");
    expect(words("123", "es", true)).toBe("centésimo vigésimo tercero");
    expect(words("2000", "es", true)).toBe("dosmilésimo");
  });
});

describe("German", function () {
  it("spells compound cardinals", function () {
    expect(words("1", "de")).toBe("eins");
    expect(words("21", "de")).toBe("einundzwanzig");
    expect(words("101", "de")).toBe("einhunderteins");
    expect(words("1234", "de")).toBe("eintausendzweihundertvierunddreißig");
    expect(words("1000000", "de")).toBe("eine Million");
    expect(words("2500000", "de")).toBe("zwei Millionen fünfhunderttausend");
    expect(words("3000000000", "de")).toBe("drei Milliarden");
  });

  it("spells ordinals", function () {
    expect(words("1", "de", true)).toBe("erste");
    expect(words("3", "de", true)).toBe("dritte");
    expect(words("7", "de", true)).toBe("siebte");
    expect(words("8", "de", true)).toBe("achte");
    expect(words("19", "de", true)).toBe("neunzehnte");
    expect(words("20", "de", true)).toBe("zwanzigste");
    expect(words("101", "de", true)).toBe("einhunderterste");
  });
});

describe("Italian", function () {
  it("spells cardinals with elision and accents", function () {
    expect(words("21", "it")).toBe("ventuno");
    expect(words("23", "it")).toBe("ventitré");
    expect(words("28", "it")).toBe("ventotto");
    expect(words("108", "it")).toBe("centotto");
    expect(words("180", "it")).toBe("centottanta");
    expect(words("1000", "it")).toBe("mille");
    expect(words("2023", "it")).toBe("duemilaventitré");
    expect(words("21000", "it")).toBe("ventunmila");
    expect(words("1000000", "it")).toBe("un milione");
    expect(words("2000000", "it")).toBe("due milioni");
  });

  it("spells ordinals", function () {
    expect(words("3", "it", true)).toBe("terzo");
    expect(words("11", "it", true)).toBe("undicesimo");
    expect(words("21", "it", true)).toBe("ventunesimo");
    expect(words("23", "it", true)).toBe("ventitreesimo");
    expect(words("26", "it", true)).toBe("ventiseiesimo");
    expect(words("1000", "it", true)).toBe("millesimo");
    expect(words("2000", "it", true)).toBe("duemillesimo");
  });
});

describe("French", function () {
  it("spells cardinals with the vigesimal tens and plural rules", function () {
    expect(words("21", "fr")).toBe("vingt et un");
    expect(words("71", "fr")).toBe("soixante et onze");
    expect(words("77", "fr")).toBe("soixante-dix-sept");
    expect(words("80", "fr")).toBe("quatre-vingts");
    expect(words("81", "fr")).toBe("quatre-vingt-un");
    expect(words("99", "fr")).toBe("quatre-vingt-dix-neuf");
    expect(words("200", "fr")).toBe("deux cents");
    expect(words("201", "fr")).toBe("deux cent un");
    expect(words("80000", "fr")).toBe("quatre-vingt mille");
    expect(words("200000", "fr")).toBe("deux cent mille");
    expect(words("2000000", "fr")).toBe("deux millions");
  });

  it("spells ordinals", function () {
    expect(words("1", "fr", true)).toBe("premier");
    expect(words("5", "fr", true)).toBe("cinquième");
    expect(words("9", "fr", true)).toBe("neuvième");
    expect(words("21", "fr", true)).toBe("vingt et unième");
    expect(words("80", "fr", true)).toBe("quatre-vingtième");
    expect(words("1000", "fr", true)).toBe("millième");
  });
});

describe("Portuguese", function () {
  it("joins groups with e", function () {
    expect(words("100", "pt")).toBe("cem");
    expect(words("123", "pt")).toBe("cento e vinte e três");
    expect(words("1001", "pt")).toBe("mil e um");
    expect(words("1234", "pt")).toBe("mil duzentos e trinta e quatro");
    expect(words("1500000", "pt")).toBe("um milhão e quinhentos mil");
    expect(words("2000000000", "pt")).toBe("dois bilhões");
  });

  it("spells ordinals", function () {
    expect(words("1", "pt", true)).toBe("primeiro");
    expect(words("23", "pt", true)).toBe("vigésimo terceiro");
    expect(words("1000", "pt", true)).toBe("milésimo");
  });
});

describe("Chinese", function () {
  it("groups by 万 and 亿 and inserts 零", function () {
    expect(words("12", "zh")).toBe("十二");
    expect(words("123", "zh")).toBe("一百二十三");
    expect(words("1010", "zh")).toBe("一千零一十");
    expect(words("100010", "zh")).toBe("十万零一十");
    expect(words("100000001", "zh")).toBe("一亿零一");
    expect(words("3.14", "zh")).toBe("三点一四");
    expect(words("-5", "zh")).toBe("负五");
    expect(words("21", "zh", true)).toBe("第二十一");
  });
});

describe("Japanese", function () {
  it("groups by 万 and omits 一 before 十 and 百", function () {
    expect(words("10", "ja")).toBe("十");
    expect(words("111", "ja")).toBe("百十一");
    expect(words("1005", "ja")).toBe("千五");
    expect(words("10001", "ja")).toBe("一万一");
    expect(words("10000000", "ja")).toBe("一千万");
    expect(words("123456789", "ja")).toBe("一億二千三百四十五万六千七百八十九");
    expect(words("2", "ja", true)).toBe("第二");
  });
});

describe("amountToChequeWords", function () {
  it("writes cheque amounts in English and Spanish", function () {
    expect(cheque("123.45", "en", "USD")).toBe("One hundred twenty-three US dollars and 45/100");
    expect(cheque("1", "en", "USD")).toBe("One US dollar and 00/100");
    expect(cheque("21", "es", "EUR")).toBe("Veintiún euros con 00/100");
    expect(cheque("1000000", "es", "MXN")).toBe("Un millón de pesos mexicanos con 00/100");
    expect(cheque("1234.5", "es", "USD")).toBe(
      "Mil doscientos treinta y cuatro dólares estadounidenses con 50/100",
    );
  });

  it("uses financial numerals for yuan and the formal style for yen", function () {
    expect(cheque("1234.56", "zh", "CNY")).toBe("人民币壹仟贰佰叁拾肆元伍角陆分");
    expect(cheque("100", "zh", "CNY")).toBe("人民币壹佰元整");
    expect(cheque("12345", "ja", "JPY")).toBe("金壱萬弐千参百四拾五円也");
  });

  it("rounds cents and rejects negative amounts", function () {
    expect(cheque("9.999", "en", "USD")).toBe("Ten US dollars and 00/100");
    expect(cheque("-5", "en", "USD")).toBe("invalid");
  });
});
