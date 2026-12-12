const superscriptDigits = "⁰¹²³⁴⁵⁶⁷⁸⁹";

export function toSuperscript(value: number | bigint) {
  return String(value)
    .split("")
    .map(function toSuperscriptDigit(character) {
      return character === "-" ? "⁻" : (superscriptDigits[Number(character)] ?? character);
    })
    .join("");
}
