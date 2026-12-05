import type { NumberWordsLanguage } from "./number-words-types";

const units = [
  "zero",
  "um",
  "dois",
  "três",
  "quatro",
  "cinco",
  "seis",
  "sete",
  "oito",
  "nove",
  "dez",
  "onze",
  "doze",
  "treze",
  "catorze",
  "quinze",
  "dezesseis",
  "dezessete",
  "dezoito",
  "dezenove",
];
const tens = [
  "",
  "",
  "vinte",
  "trinta",
  "quarenta",
  "cinquenta",
  "sessenta",
  "setenta",
  "oitenta",
  "noventa",
];
const hundreds = [
  "",
  "cento",
  "duzentos",
  "trezentos",
  "quatrocentos",
  "quinhentos",
  "seiscentos",
  "setecentos",
  "oitocentos",
  "novecentos",
];
const scales: readonly (readonly [string, string])[] = [
  ["", ""],
  ["mil", "mil"],
  ["milhão", "milhões"],
  ["bilhão", "bilhões"],
  ["trilhão", "trilhões"],
];

function belowThousand(value: number) {
  if (value === 100) return "cem";
  const rest = value % 100;
  const parts = [hundreds[Math.floor(value / 100)] ?? ""];
  if (rest < 20) parts.push(rest ? (units[rest] ?? "") : "");
  else parts.push(tens[Math.floor(rest / 10)] ?? "", rest % 10 ? (units[rest % 10] ?? "") : "");
  return parts.filter(Boolean).join(" e ");
}

function cardinal(value: number) {
  if (value === 0) return "zero";
  const groups: { scale: number; value: number }[] = [];
  let remaining = value;
  for (let scale = 0; remaining > 0; scale += 1) {
    if (remaining % 1000) groups.unshift({ scale, value: remaining % 1000 });
    remaining = Math.floor(remaining / 1000);
  }
  return groups
    .map(function spellGroup(group, index) {
      const [singular, plural] = scales[group.scale] ?? ["", ""];
      const words =
        group.scale === 1 && group.value === 1
          ? "mil"
          : `${belowThousand(group.value)}${singular ? ` ${group.value === 1 ? singular : plural}` : ""}`;
      const isLast = index === groups.length - 1;
      const joiner =
        index === 0 ? "" : isLast && (group.value < 100 || group.value % 100 === 0) ? " e " : " ";
      return joiner + words;
    })
    .join("");
}

const ordinalUnits = [
  "",
  "primeiro",
  "segundo",
  "terceiro",
  "quarto",
  "quinto",
  "sexto",
  "sétimo",
  "oitavo",
  "nono",
];
const ordinalTens = [
  "",
  "décimo",
  "vigésimo",
  "trigésimo",
  "quadragésimo",
  "quinquagésimo",
  "sexagésimo",
  "septuagésimo",
  "octogésimo",
  "nonagésimo",
];
const ordinalHundreds = [
  "",
  "centésimo",
  "ducentésimo",
  "trecentésimo",
  "quadringentésimo",
  "quingentésimo",
  "sexcentésimo",
  "septingentésimo",
  "octingentésimo",
  "noningentésimo",
];

function ordinalBelowThousand(value: number) {
  return [
    ordinalHundreds[Math.floor(value / 100)] ?? "",
    ordinalTens[Math.floor((value % 100) / 10)] ?? "",
    ordinalUnits[value % 10] ?? "",
  ]
    .filter(Boolean)
    .join(" ");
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
        : `${ordinalBelowThousand(thousands)} milésimo`;
  return [thousandWord, rest ? ordinalBelowThousand(rest) : ""].filter(Boolean).join(" ");
}

/** Brazilian Portuguese with the short scale: “cento e vinte e três”, “um bilhão”. */
export const portugueseNumberWords: NumberWordsLanguage = {
  cardinal,
  ordinal,
  digit: function digitWord(digit) {
    return units[digit] ?? "";
  },
  point: "vírgula",
  minus: "menos",
};
