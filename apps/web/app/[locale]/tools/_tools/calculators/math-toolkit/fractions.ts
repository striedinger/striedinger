import { bigOne, bigTen, bigZero } from "./big-constants";
import { absBigInt, gcd } from "./big-integers";

/** An exact rational number, always in lowest terms with a positive denominator. */
export interface Fraction {
  denominator: bigint;
  numerator: bigint;
}

function createFraction(numerator: bigint, denominator: bigint): Fraction | null {
  if (denominator === bigZero) return null;
  const sign = denominator < bigZero ? -bigOne : bigOne;
  const divisor = gcd(numerator, denominator) || bigOne;
  return { numerator: (sign * numerator) / divisor, denominator: (sign * denominator) / divisor };
}

/**
 * Parses an exact decimal such as `-1.25`, or one with a repeating part in parentheses such as
 * `0.1(6)`, as a fraction.
 */
export function parseDecimal(text: string): Fraction | null {
  const match = /^([+-]?)(\d*)(?:\.(\d*)(?:\((\d+)\))?)?$/.exec(text.trim().replace(/^−/, "-"));
  if (!match) return null;
  const [, sign = "", whole = "", decimals = "", repeating = ""] = match;
  if (!whole && !decimals && !repeating) return null;
  const negative = sign === "-" ? -bigOne : bigOne;
  const scale = bigTen ** BigInt(decimals.length);
  const fixed = BigInt(`${whole || "0"}${decimals}`);
  if (!repeating) return createFraction(negative * fixed, scale);
  const repeatScale = bigTen ** BigInt(repeating.length);
  const withRepeat = BigInt(`${whole || "0"}${decimals}${repeating}`);
  return createFraction(negative * (withRepeat - fixed), scale * (repeatScale - bigOne));
}

/** Parses `3/4`, `-1 1/2`, `2`, or a decimal like `0.75` as a fraction. */
export function parseFraction(text: string): Fraction | null {
  const trimmed = text.trim().replace(/^−/, "-");
  const mixed = /^([+-]?)(\d+)\s+(\d+)\s*\/\s*(\d+)$/.exec(trimmed);
  if (mixed) {
    const [, sign, whole = "0", numerator = "0", denominator = "1"] = mixed;
    const base = createFraction(
      BigInt(whole) * BigInt(denominator) + BigInt(numerator),
      BigInt(denominator),
    );
    if (!base) return null;
    return sign === "-" ? { ...base, numerator: -base.numerator } : base;
  }
  const simple = /^(.+?)\s*\/\s*(.+)$/.exec(trimmed);
  if (simple) {
    const numerator = parseDecimal(simple[1] ?? "");
    const denominator = parseDecimal(simple[2] ?? "");
    if (!numerator || !denominator) return null;
    return divideFractions(numerator, denominator);
  }
  return parseDecimal(trimmed);
}

export function addFractions(first: Fraction, second: Fraction) {
  return createFraction(
    first.numerator * second.denominator + second.numerator * first.denominator,
    first.denominator * second.denominator,
  );
}

export function subtractFractions(first: Fraction, second: Fraction) {
  return addFractions(first, { ...second, numerator: -second.numerator });
}

export function multiplyFractions(first: Fraction, second: Fraction) {
  return createFraction(first.numerator * second.numerator, first.denominator * second.denominator);
}

export function divideFractions(first: Fraction, second: Fraction) {
  return createFraction(first.numerator * second.denominator, first.denominator * second.numerator);
}

/** Writes a fraction as `-3/4`, or as an integer when the denominator is 1. */
export function formatFraction({ denominator, numerator }: Fraction) {
  return denominator === bigOne ? String(numerator) : `${numerator}/${denominator}`;
}

/** Writes an improper fraction as a mixed number, such as `-1 1/2`. */
export function formatMixedNumber({ denominator, numerator }: Fraction) {
  const whole = absBigInt(numerator) / denominator;
  const remainder = absBigInt(numerator) % denominator;
  const sign = numerator < bigZero ? "-" : "";
  if (remainder === bigZero) return `${sign}${whole}`;
  if (whole === bigZero) return `${sign}${remainder}/${denominator}`;
  return `${sign}${whole} ${remainder}/${denominator}`;
}

/**
 * Writes a fraction's exact decimal expansion, with any repeating digits in parentheses, such
 * as `0.1(6)`. Expansions longer than `maxDigits` are cut and end with `…`.
 */
export function toRepeatingDecimal({ denominator, numerator }: Fraction, maxDigits = 60) {
  const sign = numerator < bigZero ? "-" : "";
  const absolute = absBigInt(numerator);
  const whole = absolute / denominator;
  let remainder = absolute % denominator;
  if (remainder === bigZero) return `${sign}${whole}`;
  const seen = new Map<bigint, number>();
  let digits = "";
  while (remainder !== bigZero && digits.length < maxDigits) {
    const repeatStart = seen.get(remainder);
    if (repeatStart !== undefined) {
      return `${sign}${whole}.${digits.slice(0, repeatStart)}(${digits.slice(repeatStart)})`;
    }
    seen.set(remainder, digits.length);
    remainder *= bigTen;
    digits += String(remainder / denominator);
    remainder %= denominator;
  }
  return `${sign}${whole}.${digits}${remainder === bigZero ? "" : "…"}`;
}

/** The closest fraction to `value` whose denominator is at most `maxDenominator`. */
export function approximateFraction(value: number, maxDenominator: number): Fraction | null {
  if (!Number.isFinite(value)) return null;
  let [previousNumerator, numerator] = [0, 1];
  let [previousDenominator, denominator] = [1, 0];
  let remainder = value;
  for (let step = 0; step < 64; step += 1) {
    const whole = Math.floor(remainder);
    const nextDenominator = whole * denominator + previousDenominator;
    if (nextDenominator > maxDenominator) break;
    [previousNumerator, numerator] = [numerator, whole * numerator + previousNumerator];
    [previousDenominator, denominator] = [denominator, nextDenominator];
    if (Math.abs(remainder - whole) < 1e-12) break;
    remainder = 1 / (remainder - whole);
  }
  return createFraction(BigInt(numerator), BigInt(denominator));
}
