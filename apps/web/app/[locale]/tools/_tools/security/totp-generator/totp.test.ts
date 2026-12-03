import { describe, expect, it } from "vitest";

import { base32ToBytes, bytesToBase32 } from "../shared/byte-encoding";
import {
  buildOtpAuthUri,
  generateTotp,
  parseOtpAuthUri,
  verifyTotp,
  type OtpAlgorithm,
} from "./totp";

const encoder = new TextEncoder();

const rfc6238Secrets: Readonly<Record<OtpAlgorithm, Uint8Array<ArrayBuffer>>> = {
  "SHA-1": encoder.encode("12345678901234567890"),
  "SHA-256": encoder.encode("12345678901234567890123456789012"),
  "SHA-512": encoder.encode("1234567890123456789012345678901234567890123456789012345678901234"),
};

const rfc6238Vectors = [
  [59, "94287082", "46119246", "90693936"],
  [1_111_111_109, "07081804", "68084774", "25091201"],
  [1_111_111_111, "14050471", "67062674", "99943326"],
  [1_234_567_890, "89005924", "91819424", "93441116"],
  [2_000_000_000, "69279037", "90698825", "38618901"],
  [20_000_000_000, "65353130", "77737706", "47863826"],
] as const;

describe("TOTP", function () {
  it.each(rfc6238Vectors)(
    "matches the RFC 6238 test vectors at %i seconds",
    async function (time, sha1, sha256, sha512) {
      const codes = await Promise.all(
        (["SHA-1", "SHA-256", "SHA-512"] as const).map(function codeFor(algorithm) {
          return generateTotp(rfc6238Secrets[algorithm], time, {
            algorithm,
            digits: 8,
            period: 30,
          });
        }),
      );
      expect(codes).toEqual([sha1, sha256, sha512]);
    },
  );

  it("accepts codes from the next or previous step only", async function () {
    const secret = rfc6238Secrets["SHA-1"];
    const settings = { algorithm: "SHA-1", digits: 8, period: 30 } as const;
    expect(await verifyTotp(secret, "94287082", 59 + 30, settings)).toBe(-1);
    expect(await verifyTotp(secret, "9428 7082", 59, settings)).toBe(0);
    expect(await verifyTotp(secret, "94287082", 59 + 90, settings)).toBeUndefined();
  });
});

describe("otpauth links", function () {
  it("reads the issuer, account, and parameters", function () {
    expect(
      parseOtpAuthUri(
        "otpauth://totp/ACME%20Co:jane@example.com?secret=JBSWY3DPEHPK3PXP&issuer=ACME%20Co&algorithm=SHA256&digits=8&period=60",
      ),
    ).toEqual({
      issuer: "ACME Co",
      account: "jane@example.com",
      secret: "JBSWY3DPEHPK3PXP",
      algorithm: "SHA-256",
      digits: 8,
      period: 60,
    });
    expect(parseOtpAuthUri("otpauth://hotp/x?secret=JBSWY3DPEHPK3PXP")).toBeUndefined();
    expect(parseOtpAuthUri("otpauth://totp/x?secret=not*base32")).toBeUndefined();
    expect(parseOtpAuthUri("otpauth://totp/bad%E0label?secret=JBSWY3DPEHPK3PXP")).toBeUndefined();
  });

  it("round-trips a link it builds", function () {
    const account = {
      issuer: "Example",
      account: "me@example.com",
      secret: "JBSWY3DPEHPK3PXP",
      algorithm: "SHA-1",
      digits: 6,
      period: 30,
    } as const;
    expect(parseOtpAuthUri(buildOtpAuthUri(account))).toEqual(account);
  });

  it("decodes Base32 written in groups and lowercase", function () {
    expect(bytesToBase32(base32ToBytes("jbsw y3dp ehpk 3pxp") as Uint8Array)).toBe(
      "JBSWY3DPEHPK3PXP",
    );
  });
});
