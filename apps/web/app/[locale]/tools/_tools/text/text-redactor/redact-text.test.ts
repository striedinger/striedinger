import { describe, expect, it } from "vitest";

import {
  detectSensitiveData,
  isValidCardNumber,
  isValidIban,
  redactText,
  sensitiveDataTypes,
  type DetectionSettings,
} from "./redact-text";

const settings: DetectionSettings = {
  customPattern: "",
  customWords: "",
  enabledTypes: new Set(sensitiveDataTypes),
  names: "",
};

function detectTypes(text: string, overrides: Partial<DetectionSettings> = {}) {
  return detectSensitiveData(text, { ...settings, ...overrides }).map(function summarize(match) {
    return `${match.type}:${match.value}`;
  });
}

describe("checksums", function () {
  it("validates card numbers with Luhn", function () {
    expect(isValidCardNumber("4111 1111 1111 1111")).toBe(true);
    expect(isValidCardNumber("4111-1111-1111-1112")).toBe(false);
    expect(isValidCardNumber("378282246310005")).toBe(true);
    expect(isValidCardNumber("1234")).toBe(false);
  });

  it("validates IBANs with mod 97", function () {
    expect(isValidIban("GB82 WEST 1234 5698 7654 32")).toBe(true);
    expect(isValidIban("DE89370400440532013000")).toBe(true);
    expect(isValidIban("DE89370400440532013001")).toBe(false);
  });
});

describe("detectSensitiveData", function () {
  it("finds each type without overlapping matches", function () {
    expect(
      detectTypes(
        "Mail ann@example.com, call +1 415-555-0100, card 4111 1111 1111 1111, IBAN GB82 WEST 1234 5698 7654 32, SSN 123-45-6789, IP 10.0.0.1, see https://ex.com on 2024-05-01.",
      ),
    ).toEqual([
      "email:ann@example.com",
      "phone:+1 415-555-0100",
      "card:4111 1111 1111 1111",
      "iban:GB82 WEST 1234 5698 7654 32",
      "ssn:123-45-6789",
      "ip:10.0.0.1",
      "url:https://ex.com",
      "date:2024-05-01",
    ]);
  });

  it("ignores card numbers that fail Luhn and matches names and custom terms", function () {
    expect(
      detectTypes("Jane Doe paid with 4111 1111 1111 1112 for Project X and ticket ABC-123.", {
        customPattern: String.raw`[A-Z]{3}-\d+`,
        customWords: "project x",
        enabledTypes: new Set(["name", "custom", "card"]),
        names: "Jane Doe\nJohn",
      }),
    ).toEqual(["name:Jane Doe", "custom:Project X", "custom:ABC-123"]);
  });
});

describe("redactText", function () {
  const text = "Card 4111 1111 1111 1111 and ann@example.com";
  const matches = detectSensitiveData(text, settings);

  it("replaces matches in each style", function () {
    expect(redactText(text, matches, new Set(), "labels")).toBe("Card [CARD] and [EMAIL]");
    expect(redactText(text, matches, new Set(), "redacted")).toBe("Card [REDACTED] and [REDACTED]");
    expect(redactText(text, matches, new Set(), "partial")).toBe(
      "Card •••• •••• •••• 1111 and •••@••••••e.com",
    );
    expect(
      redactText(
        "a 4111111111111111",
        detectSensitiveData("a 4111111111111111", settings),
        new Set(),
        "blocks",
      ),
    ).toBe("a ████████████████");
  });

  it("keeps matches the reviewer turned off", function () {
    const emailIds = matches
      .filter(function isEmail(match) {
        return match.type === "email";
      })
      .map(function getId(match) {
        return match.id;
      });
    expect(redactText(text, matches, new Set(emailIds), "labels")).toBe(
      "Card [CARD] and ann@example.com",
    );
  });
});
