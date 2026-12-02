import { describe, expect, it } from "vitest";

import { paginateLines, wrapLine, wrapText } from "./layout-text";

function measure(text: string) {
  return text.length * 10;
}

describe("wrapLine", function () {
  it("breaks at spaces without trailing whitespace", function () {
    expect(wrapLine("the quick brown fox", measure, 100)).toEqual(["the quick", "brown fox"]);
  });

  it("splits words longer than a line", function () {
    expect(wrapLine("abcdefghijklmnop", measure, 50)).toEqual(["abcde", "fghij", "klmno", "p"]);
  });

  it("keeps short lines and indentation", function () {
    expect(wrapLine("    indented", measure, 200)).toEqual(["    indented"]);
    expect(wrapLine("", measure, 10)).toEqual([""]);
  });
});

describe("wrapText", function () {
  it("keeps blank lines and expands tabs", function () {
    expect(wrapText("a\r\n\n\tb", measure, 100)).toEqual(["a", "", "    b"]);
  });
});

describe("paginateLines", function () {
  it("fills pages and always returns at least one", function () {
    expect(paginateLines(["1", "2", "3"], 2)).toEqual([["1", "2"], ["3"]]);
    expect(paginateLines([], 40)).toEqual([[]]);
  });
});
