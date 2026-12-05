import { describe, expect, it } from "vitest";

import {
  generatePassphrase,
  generatePassword,
  generatePin,
  getPassphraseEntropy,
  getPasswordEntropy,
  isWeakPin,
  type PasswordOptions,
} from "./generate-password";
import { passphraseWords } from "./passphrase-words";
import { analyzePassword, describeCrackTime, estimateCrackSeconds } from "./password-strength";

const allSets: PasswordOptions = {
  length: 24,
  sets: new Set(["upper", "lower", "digits", "symbols"]),
  excludeAmbiguous: false,
  exclude: "",
  requireEach: true,
};

function passwordFor(options: PasswordOptions) {
  const password = generatePassword(options);
  if (password === undefined) throw new Error("No characters are allowed");
  return password;
}

describe("passwords", function () {
  it("uses every chosen set and never an excluded character", function () {
    for (let attempt = 0; attempt < 50; attempt += 1) {
      const password = passwordFor({
        ...allSets,
        length: 4,
        excludeAmbiguous: true,
        exclude: "xyz",
      });
      expect(password).toHaveLength(4);
      expect(password).toMatch(/[A-Z]/);
      expect(password).toMatch(/[a-z]/);
      expect(password).toMatch(/\d/);
      expect(password).toMatch(/[^A-Za-z\d]/);
      expect(password).not.toMatch(/[xyzIl1O0o]/);
    }
  });

  it("reports entropy from the size of the alphabet", function () {
    expect(getPasswordEntropy({ ...allSets, length: 10, sets: new Set(["digits"]) })).toBeCloseTo(
      10 * Math.log2(10),
    );
    expect(generatePassword({ ...allSets, sets: new Set() })).toBeUndefined();
  });
});

describe("passphrases", function () {
  it("draws from a list of at least 2048 distinct words", function () {
    expect(new Set(passphraseWords).size).toBe(passphraseWords.length);
    expect(passphraseWords.length).toBeGreaterThanOrEqual(2048);
    expect(
      passphraseWords.every(function isSimpleWord(word) {
        return /^[a-z]{3,9}$/.test(word);
      }),
    ).toBe(true);
  });

  it("states entropy as bits per word plus the digit and symbol", function () {
    const options = {
      wordCount: 5,
      separator: "-",
      capitalize: true,
      includeNumber: false,
      includeSymbol: false,
    };
    expect(getPassphraseEntropy(options, 2048)).toBe(55);
    expect(getPassphraseEntropy({ ...options, includeNumber: true }, 2048)).toBeCloseTo(
      55 + Math.log2(10) + Math.log2(5),
    );
    const passphrase = generatePassphrase(options, passphraseWords);
    expect(passphrase.split("-")).toHaveLength(5);
    expect(passphrase).toMatch(/^[A-Z]/);
  });
});

describe("PINs", function () {
  it("recognizes guessable PINs and avoids them when asked", function () {
    expect(["1234", "0000", "1212", "9876", "1990", "890123"].every(isWeakPin)).toBe(true);
    expect(isWeakPin("4831")).toBe(false);
    for (let attempt = 0; attempt < 50; attempt += 1) {
      expect(isWeakPin(generatePin(4, true))).toBe(false);
    }
  });
});

describe("analyzePassword", function () {
  it("rates common and patterned passwords as weak", function () {
    expect(analyzePassword("password").warnings).toContain("common");
    expect(analyzePassword("P@ssw0rd").level).toBe(0);
    expect(analyzePassword("qwerty12345").level).toBeLessThanOrEqual(1);
    expect(analyzePassword("aaaaaaaaaaaa").warnings).toContain("repeat");
    expect(analyzePassword("abcdefgh1990").warnings).toEqual(
      expect.arrayContaining(["sequence", "year"]),
    );
  });

  it("warns about passwords shorter than 12 characters", function () {
    expect(analyzePassword("v8#Lq2!zR9@").warnings).toContain("short");
    expect(analyzePassword("v8#Lq2!zR9@w").warnings).not.toContain("short");
  });

  it("checks a long pasted text quickly", function () {
    const started = performance.now();
    analyzePassword("v8#Lq2!zR9@wT4$mK7pX".repeat(2_000));
    expect(performance.now() - started).toBeLessThan(1_000);
  });

  it("rates long random passwords as very strong", function () {
    expect(analyzePassword("v8#Lq2!zR9@wT4$mK7pX").level).toBe(4);
  });

  it("describes crack times", function () {
    expect(describeCrackTime(estimateCrackSeconds(20))).toEqual({ kind: "instant" });
    expect(describeCrackTime(estimateCrackSeconds(128))).toEqual({ kind: "centuries" });
    expect(describeCrackTime(7_200)).toEqual({ kind: "duration", unit: "hour", value: 2 });
  });
});
