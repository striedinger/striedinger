import { bigOne, bigTwo, bigZero } from "./big-constants";

export function parseBigInt(text: string): bigint | null {
  const normalized = text
    .trim()
    .replaceAll(/[\s,_']/gu, "")
    .replace(/^\+/u, "")
    .replace(/^−/u, "-");
  if (!/^-?\d+$/u.test(normalized)) return null;
  return BigInt(normalized);
}

export function parseBigIntList(text: string): bigint[] | null {
  const parts = text.split(/[\s,;]+/u).filter(Boolean);
  const values: bigint[] = [];
  for (const part of parts) {
    const value = parseBigInt(part);
    if (value === null) return null;
    values.push(value);
  }
  return values;
}

export function absBigInt(value: bigint) {
  return value < bigZero ? -value : value;
}

export function gcd(first: bigint, second: bigint) {
  let a = absBigInt(first);
  let b = absBigInt(second);
  while (b !== bigZero) {
    [a, b] = [b, a % b];
  }
  return a;
}

function lcm(first: bigint, second: bigint) {
  if (first === bigZero || second === bigZero) return bigZero;
  return absBigInt((first / gcd(first, second)) * second);
}

export function gcdAndLcm(values: readonly bigint[]) {
  let divisor = bigZero;
  let multiple = values.length > 0 ? bigOne : bigZero;
  for (const value of values) {
    divisor = gcd(divisor, value);
    multiple = lcm(multiple, value);
  }
  return { gcd: divisor, lcm: multiple };
}

export function factorial(n: number) {
  return productOfRange(bigOne, BigInt(n), bigOne);
}

export function doubleFactorial(n: number) {
  if (n <= 0) return bigOne;
  return productOfRange(n % 2 === 0 ? bigTwo : bigOne, BigInt(n), bigTwo);
}

function productOfRange(start: bigint, end: bigint, step: bigint): bigint {
  if (start > end) return bigOne;
  const count = (end - start) / step + bigOne;
  if (count <= BigInt(16)) {
    let product = bigOne;
    for (let factor = start; factor <= end; factor += step) product *= factor;
    return product;
  }
  const middle = start + (count / bigTwo) * step;
  return productOfRange(start, middle - step, step) * productOfRange(middle, end, step);
}

export function countTrailingZeros(digits: string) {
  const match = /0+$/u.exec(digits);
  return match ? match[0].length : 0;
}
