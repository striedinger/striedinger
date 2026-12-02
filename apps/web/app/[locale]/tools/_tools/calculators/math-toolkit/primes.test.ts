import { describe, expect, it } from "vitest";

import { factorize, isPrime, nextPrime, previousPrime } from "./primes";

describe("isPrime", function () {
  it("classifies small numbers", function () {
    expect(
      [BigInt(0), BigInt(1), BigInt(2), BigInt(3), BigInt(4), BigInt(97), BigInt(561)].map(isPrime),
    ).toEqual([false, false, true, true, false, true, false]);
  });

  it("is exact for 64-bit primes and strong pseudoprimes", function () {
    expect(isPrime(BigInt("18446744073709551557"))).toBe(true);
    expect(isPrime(BigInt("18446744073709551615"))).toBe(false);
    expect(isPrime(BigInt(3_215_031_751))).toBe(false);
    expect(isPrime(BigInt("3825123056546413051"))).toBe(false);
    expect(isPrime(BigInt("2305843009213693951"))).toBe(true);
  });
});

describe("factorize", function () {
  it("factors with exponents in ascending order", function () {
    expect(factorize(BigInt(360))).toEqual([
      { prime: BigInt(2), exponent: 3 },
      { prime: BigInt(3), exponent: 2 },
      { prime: BigInt(5), exponent: 1 },
    ]);
    expect(factorize(-BigInt(91))).toEqual([
      { prime: BigInt(7), exponent: 1 },
      { prime: BigInt(13), exponent: 1 },
    ]);
    expect(factorize(BigInt(1))).toEqual([]);
  });

  it("splits a 64-bit semiprime with Pollard's rho", function () {
    expect(factorize(BigInt(4_294_967_291) * BigInt(4_294_967_279))).toEqual([
      { prime: BigInt(4_294_967_279), exponent: 1 },
      { prime: BigInt(4_294_967_291), exponent: 1 },
    ]);
    expect(
      factorize(BigInt("18446744073709551615"))?.map(function describeFactor(factor) {
        return String(factor.prime);
      }),
    ).toEqual(["3", "5", "17", "257", "641", "65537", "6700417"]);
  });
});

describe("neighboring primes", function () {
  it("finds the next and previous primes", function () {
    expect(nextPrime(BigInt(1))).toBe(BigInt(2));
    expect(nextPrime(BigInt(13))).toBe(BigInt(17));
    expect(previousPrime(BigInt(13))).toBe(BigInt(11));
    expect(previousPrime(BigInt(2))).toBeNull();
    expect(nextPrime(BigInt(1_000_000_000_000))).toBe(BigInt(1_000_000_000_039));
  });
});
