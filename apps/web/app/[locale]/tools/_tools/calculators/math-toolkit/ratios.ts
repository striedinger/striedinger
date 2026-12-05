import { bigOne, bigZero } from "./big-constants";
import { gcd } from "./big-integers";
import { parseDecimal } from "./fractions";

/** Parses ratio terms written as `16:9`, `1920 : 1080`, or `2:3:5`. */
function parseRatio(text: string) {
  const terms = text.split(":").map(function trimTerm(term) {
    return term.trim();
  });
  if (terms.length < 2) return null;
  const fractions = terms.map(parseDecimal);
  if (
    fractions.some(function isInvalid(term) {
      return term === null || term.numerator < bigZero;
    })
  ) {
    return null;
  }
  return fractions.filter(function isFraction(term) {
    return term !== null;
  });
}

/** Reduces ratio terms, decimals included, to the smallest whole numbers in the same proportion. */
export function simplifyRatio(text: string) {
  const terms = parseRatio(text);
  if (!terms) return null;
  const commonDenominator = terms.reduce(function multiplyDenominators(product, term) {
    return (product * term.denominator) / gcd(product, term.denominator);
  }, bigOne);
  const wholeTerms = terms.map(function scaleTerm(term) {
    return (term.numerator * commonDenominator) / term.denominator;
  });
  const divisor = wholeTerms.reduce(function reduceGcd(result, term) {
    return gcd(result, term);
  }, bigZero);
  if (divisor === bigZero) return null;
  return wholeTerms.map(function divideTerm(term) {
    return term / divisor;
  });
}

/** Solves a : b = c : x for x. */
export function solveProportion(a: number, b: number, c: number) {
  return a === 0 ? Number.NaN : (b * c) / a;
}
