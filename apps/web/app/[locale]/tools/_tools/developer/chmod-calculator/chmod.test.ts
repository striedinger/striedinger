import { describe, expect, it } from "vitest";

import {
  applyUmask,
  isWorldWritable,
  parseOctal,
  parseSymbolic,
  quoteShellPath,
  toOctal,
  toSymbolic,
  toSymbolicClauses,
} from "./chmod";

describe("chmod conversions", function () {
  it("converts octal to symbolic and back", function () {
    for (const [octal, symbolic] of [
      ["755", "rwxr-xr-x"],
      ["644", "rw-r--r--"],
      ["600", "rw-------"],
      ["4755", "rwsr-xr-x"],
      ["2750", "rwxr-s---"],
      ["1777", "rwxrwxrwt"],
      ["1666", "rw-rw-rwT"],
      ["4644", "rwSr--r--"],
    ] as const) {
      const mode = Number.parseInt(octal, 8);
      expect(parseOctal(octal)).toBe(mode);
      expect(toSymbolic(mode)).toBe(symbolic);
      expect(parseSymbolic(symbolic)).toBe(mode);
      expect(toOctal(mode)).toBe(octal);
    }
  });

  it("accepts a file type character and rejects malformed input", function () {
    expect(parseSymbolic("drwxr-xr-x")).toBe(0o755);
    expect(parseSymbolic("rwxr-xr-")).toBeUndefined();
    expect(parseOctal("0o750")).toBe(0o750);
    expect(parseOctal("789")).toBeUndefined();
  });

  it("writes symbolic clauses for chmod", function () {
    expect(toSymbolicClauses(0o4750)).toBe("u=rwxs,g=rx,o=");
  });

  it("applies a umask to new files and directories", function () {
    expect(applyUmask(0o022)).toEqual({ file: 0o644, directory: 0o755 });
    expect(applyUmask(0o077)).toEqual({ file: 0o600, directory: 0o700 });
  });

  it("flags world-writable modes and quotes paths", function () {
    expect(isWorldWritable(0o777)).toBe(true);
    expect(isWorldWritable(0o755)).toBe(false);
    expect(quoteShellPath("my file's.txt")).toBe(String.raw`'my file'\''s.txt'`);
    expect(quoteShellPath("script.sh")).toBe("script.sh");
  });
});
