import { describe, expect, it } from "vitest";

import {
  allPermissions,
  createEncryptionArguments,
  createRandomPassword,
} from "./encryption-arguments";

describe("createEncryptionArguments", function () {
  it("encrypts with AES-256 and ends the encryption options", function () {
    const parameters = createEncryptionArguments("open sesame", "owner", allPermissions);
    expect(parameters.slice(0, 4)).toEqual([
      "--encrypt",
      "--user-password=open sesame",
      "--owner-password=owner",
      "--bits=256",
    ]);
    expect(parameters.at(-1)).toBe("--");
  });

  it("turns each restriction into its qpdf flag", function () {
    const parameters = createEncryptionArguments("", "owner", {
      annotating: false,
      assembly: true,
      copying: false,
      formFilling: true,
      modifying: false,
      printing: "low",
    });
    expect(parameters).toContain("--user-password=");
    expect(parameters).toContain("--print=low");
    expect(parameters).toContain("--extract=n");
    expect(parameters).toContain("--modify-other=n");
    expect(parameters).toContain("--annotate=n");
    expect(parameters).toContain("--form=y");
    expect(parameters).toContain("--assemble=y");
  });
});

describe("createRandomPassword", function () {
  it("creates distinct passwords without characters that need escaping", function () {
    const first = createRandomPassword();
    expect(first).toMatch(/^[A-Za-z0-9]{20,}$/);
    expect(createRandomPassword()).not.toBe(first);
  });
});
