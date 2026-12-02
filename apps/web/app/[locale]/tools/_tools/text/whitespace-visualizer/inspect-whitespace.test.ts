import { describe, expect, it } from "vitest";

import {
  convertLeadingSpacesToTabs,
  convertTabsToSpaces,
  countLineEndings,
  findInvisibleCharacters,
  hasMixedIndentation,
  normalizeLineEndings,
  normalizeSpaces,
  removeInvisibleCharacters,
  tokenizeWhitespace,
  trimTrailingWhitespace,
} from "./inspect-whitespace";

describe("whitespace inspection", function () {
  it("lists invisible characters with lines, columns, and names", function () {
    expect(findInvisibleCharacters("\uFEFFa\u200Bb\r\n\tc\u00A0")).toEqual([
      { codePoint: 0xfeff, column: 1, index: 0, line: 1, name: "Byte order mark" },
      { codePoint: 0x200b, column: 3, index: 2, line: 1, name: "Zero-width space" },
      { codePoint: 0x09, column: 1, index: 6, line: 2, name: "Tab" },
      { codePoint: 0xa0, column: 3, index: 8, line: 2, name: "No-break space" },
    ]);
  });

  it("counts line endings and detects mixed indentation", function () {
    expect(countLineEndings("a\r\nb\nc\rd\r\n")).toEqual({ cr: 1, crlf: 2, lf: 1 });
    expect(hasMixedIndentation("\ta\n  b")).toBe(true);
    expect(hasMixedIndentation("\ta\n\tb")).toBe(false);
  });

  it("tokenizes whitespace and flags trailing runs", function () {
    expect(tokenizeWhitespace("a b \u200B\n")).toEqual([
      { kind: "text", value: "a" },
      { kind: "space", trailing: false, value: " " },
      { kind: "text", value: "b" },
      { kind: "space", trailing: false, value: " " },
      { kind: "invisible", label: "ZWSP", value: "\u200B" },
      { kind: "lineEnd", value: "\n" },
    ]);
    expect(tokenizeWhitespace("x \t")).toEqual([
      { kind: "text", value: "x" },
      { kind: "space", trailing: true, value: " " },
      { kind: "tab", trailing: true, value: "\t" },
    ]);
  });

  it("cleans up invisibles, spaces, tabs, and line endings", function () {
    expect(removeInvisibleCharacters("a\u200Bb\uFEFF\u00AD c\t👩\u200D💻")).toBe(
      "ab c\t👩\u200D💻",
    );
    expect(normalizeSpaces("a\u00A0b\u202Fc")).toBe("a b c");
    expect(convertTabsToSpaces("a\tb\n\tc", 4)).toBe("a   b\n    c");
    expect(convertLeadingSpacesToTabs("      x\n  \ty", 4)).toBe("\t  x\n\ty");
    expect(normalizeLineEndings("a\r\nb\rc\n", "\r\n")).toBe("a\r\nb\r\nc\r\n");
    expect(trimTrailingWhitespace("a  \nb\t\r\nc ")).toBe("a\nb\r\nc");
  });
});
