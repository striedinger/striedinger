const superscriptDigits = "⁰¹²³⁴⁵⁶⁷⁸⁹";

/** Writes an integer exponent with superscript digits, such as ³ or ¹². */
export function toSuperscript(value: number | bigint) {
  return String(value)
    .split("")
    .map(function toSuperscriptDigit(character) {
      return character === "-" ? "⁻" : (superscriptDigits[Number(character)] ?? character);
    })
    .join("");
}
