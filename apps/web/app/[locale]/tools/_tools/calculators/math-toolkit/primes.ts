import { bigOne, bigTwo, bigZero } from "./big-constants";
import { absBigInt, gcd } from "./big-integers";

const smallPrimes = [
  bigTwo,
  BigInt(3),
  BigInt(5),
  BigInt(7),
  BigInt(11),
  BigInt(13),
  BigInt(17),
  BigInt(19),
  BigInt(23),
  BigInt(29),
  BigInt(31),
  BigInt(37),
];

/** Below this bound, Miller–Rabin with the first twelve primes as bases is exact. */
export const deterministicPrimeLimit = BigInt("3317044064679887385961981");

function modPow(base: bigint, exponent: bigint, modulus: bigint) {
  let result = bigOne;
  let power = base % modulus;
  let remaining = exponent;
  while (remaining > bigZero) {
    if (remaining & bigOne) result = (result * power) % modulus;
    power = (power * power) % modulus;
    remaining >>= bigOne;
  }
  return result;
}

/** Miller–Rabin, deterministic for every n below `deterministicPrimeLimit` (beyond 2⁶⁴). */
export function isPrime(n: bigint) {
  if (n < bigTwo) return false;
  for (const prime of smallPrimes) {
    if (n === prime) return true;
    if (n % prime === bigZero) return false;
  }
  let oddPart = n - bigOne;
  let twos = bigZero;
  while ((oddPart & bigOne) === bigZero) {
    oddPart >>= bigOne;
    twos += bigOne;
  }
  return smallPrimes.every(function passesWitness(witness) {
    let x = modPow(witness, oddPart, n);
    if (x === bigOne || x === n - bigOne) return true;
    for (let round = bigOne; round < twos; round += bigOne) {
      x = (x * x) % n;
      if (x === n - bigOne) return true;
    }
    return false;
  });
}

/** Finds a nontrivial factor of an odd composite with Pollard's rho (Brent's variant). */
function pollardRho(n: bigint) {
  for (let constant = bigOne; constant < BigInt(100); constant += bigOne) {
    let x = bigTwo;
    let y = bigTwo;
    let divisor = bigOne;
    let product = bigOne;
    let steps = 0;
    while (divisor === bigOne) {
      x = (x * x + constant) % n;
      y = (y * y + constant) % n;
      y = (y * y + constant) % n;
      product = (product * absBigInt(x - y)) % n;
      steps += 1;
      if (steps % 64 === 0 || product === bigZero) {
        divisor = gcd(product, n);
        if (product === bigZero) break;
      }
      if (steps > 2_000_000) return null;
    }
    if (divisor !== bigOne && divisor !== n) return divisor;
  }
  return null;
}

/**
 * Factors |n| into primes in ascending order with exponents. Returns null when a factor
 * resists Pollard's rho, which only happens far beyond 64-bit numbers.
 */
export function factorize(n: bigint): { exponent: number; prime: bigint }[] | null {
  let remaining = absBigInt(n);
  if (remaining < bigTwo) return [];
  const factors: bigint[] = [];
  for (
    let divisor = bigTwo;
    divisor < BigInt(1000) && divisor * divisor <= remaining;
    divisor += bigOne
  ) {
    while (remaining % divisor === bigZero) {
      factors.push(divisor);
      remaining /= divisor;
    }
  }
  const pending = remaining > bigOne ? [remaining] : [];
  while (pending.length > 0) {
    const value = pending.pop() ?? bigOne;
    if (isPrime(value)) {
      factors.push(value);
      continue;
    }
    const factor = pollardRho(value);
    if (factor === null) return null;
    pending.push(factor, value / factor);
  }
  factors.sort(function ascending(a, b) {
    return a < b ? -1 : a > b ? 1 : 0;
  });
  const grouped: { exponent: number; prime: bigint }[] = [];
  for (const prime of factors) {
    const last = grouped.at(-1);
    if (last?.prime === prime) last.exponent += 1;
    else grouped.push({ prime, exponent: 1 });
  }
  return grouped;
}

/** The smallest prime greater than n. */
export function nextPrime(n: bigint) {
  let candidate = n < bigTwo ? bigTwo : n + bigOne;
  while (!isPrime(candidate)) candidate += bigOne;
  return candidate;
}

/** The largest prime less than n, or null below 3. */
export function previousPrime(n: bigint) {
  for (let candidate = n - bigOne; candidate >= bigTwo; candidate -= bigOne) {
    if (isPrime(candidate)) return candidate;
  }
  return null;
}
