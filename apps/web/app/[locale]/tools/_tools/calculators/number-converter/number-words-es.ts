import type { NumberWordsLanguage } from "./number-words-types";

const units = [
  "cero",
  "uno",
  "dos",
  "tres",
  "cuatro",
  "cinco",
  "seis",
  "siete",
  "ocho",
  "nueve",
  "diez",
  "once",
  "doce",
  "trece",
  "catorce",
  "quince",
  "dieciséis",
  "diecisiete",
  "dieciocho",
  "diecinueve",
  "veinte",
  "veintiuno",
  "veintidós",
  "veintitrés",
  "veinticuatro",
  "veinticinco",
  "veintiséis",
  "veintisiete",
  "veintiocho",
  "veintinueve",
];
const tens = [
  "",
  "",
  "",
  "treinta",
  "cuarenta",
  "cincuenta",
  "sesenta",
  "setenta",
  "ochenta",
  "noventa",
];
const hundreds = [
  "",
  "ciento",
  "doscientos",
  "trescientos",
  "cuatrocientos",
  "quinientos",
  "seiscientos",
  "setecientos",
  "ochocientos",
  "novecientos",
];

function belowHundred(value: number) {
  if (value < 30) return units[value] ?? "";
  const unit = value % 10;
  return `${tens[Math.floor(value / 10)]}${unit ? ` y ${units[unit]}` : ""}`;
}

function belowThousand(value: number) {
  if (value === 100) return "cien";
  const hundred = Math.floor(value / 100);
  const rest = value % 100;
  return [hundred ? hundreds[hundred] : "", rest ? belowHundred(rest) : ""]
    .filter(Boolean)
    .join(" ");
}

/** Shortens a trailing “uno” before a noun: veintiuno mil → veintiún mil. */
export function apocopateSpanish(words: string) {
  return words.replace(/veintiuno$/, "veintiún").replace(/uno$/, "un");
}

function belowMillion(value: number) {
  const thousands = Math.floor(value / 1000);
  const rest = value % 1000;
  const parts: string[] = [];
  if (thousands === 1) parts.push("mil");
  else if (thousands > 1) parts.push(`${apocopateSpanish(belowThousand(thousands))} mil`);
  if (rest) parts.push(belowThousand(rest));
  return parts.join(" ");
}

function scaled(value: number, singular: string, plural: string) {
  return value === 1 ? `un ${singular}` : `${apocopateSpanish(belowMillion(value))} ${plural}`;
}

function cardinal(value: number) {
  if (value === 0) return "cero";
  const billions = Math.floor(value / 1e12);
  const millions = Math.floor((value % 1e12) / 1e6);
  const rest = value % 1e6;
  return [
    billions ? scaled(billions, "billón", "billones") : "",
    millions ? scaled(millions, "millón", "millones") : "",
    rest ? belowMillion(rest) : "",
  ]
    .filter(Boolean)
    .join(" ");
}

const ordinalUnits = [
  "",
  "primero",
  "segundo",
  "tercero",
  "cuarto",
  "quinto",
  "sexto",
  "séptimo",
  "octavo",
  "noveno",
];
const ordinalTens = [
  "",
  "décimo",
  "vigésimo",
  "trigésimo",
  "cuadragésimo",
  "quincuagésimo",
  "sexagésimo",
  "septuagésimo",
  "octogésimo",
  "nonagésimo",
];
const ordinalHundreds = [
  "",
  "centésimo",
  "ducentésimo",
  "tricentésimo",
  "cuadringentésimo",
  "quingentésimo",
  "sexcentésimo",
  "septingentésimo",
  "octingentésimo",
  "noningentésimo",
];

function ordinalBelowThousand(value: number) {
  const rest = value % 100;
  const parts = [ordinalHundreds[Math.floor(value / 100)] ?? ""];
  if (rest === 11) parts.push("undécimo");
  else if (rest === 12) parts.push("duodécimo");
  else parts.push(ordinalTens[Math.floor(rest / 10)] ?? "", ordinalUnits[rest % 10] ?? "");
  return parts.filter(Boolean).join(" ");
}

function ordinal(value: number) {
  if (value < 1 || value >= 1e6) return null;
  const thousands = Math.floor(value / 1000);
  const rest = value % 1000;
  const thousandWord =
    thousands === 0
      ? ""
      : thousands === 1
        ? "milésimo"
        : `${apocopateSpanish(belowThousand(thousands)).replaceAll(" ", "")}milésimo`;
  return [thousandWord, rest ? ordinalBelowThousand(rest) : ""].filter(Boolean).join(" ");
}

/** Spanish with the long scale: “ciento veintitrés”, “mil millones”, “vigésimo primero”. */
export const spanishNumberWords: NumberWordsLanguage = {
  cardinal,
  ordinal,
  digit: function digitWord(digit) {
    return units[digit] ?? "";
  },
  point: "coma",
  minus: "menos",
};
