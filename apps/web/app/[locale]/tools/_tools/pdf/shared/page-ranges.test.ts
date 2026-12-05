import { describe, expect, it } from "vitest";

import { expandPageRanges, formatPageRanges, parsePageRanges } from "./page-ranges";

function expand(input: string, pageCount: number) {
  const result = parsePageRanges(input, pageCount);
  return result.ok ? expandPageRanges(result.ranges) : result.error;
}

describe("parsePageRanges", function () {
  it("reads single pages, closed ranges, and open ends", function () {
    expect(expand("1-3, 5, 8-", 10)).toEqual([1, 2, 3, 5, 8, 9, 10]);
    expect(expand("-2; 9", 9)).toEqual([1, 2, 9]);
  });

  it("keeps order, repeats, and descending ranges", function () {
    expect(expand("4-2, 2", 5)).toEqual([4, 3, 2, 2]);
  });

  it("accepts spaces and dashes typed by phones", function () {
    expect(expand(" 2 – 4 ", 5)).toEqual([2, 3, 4]);
  });

  it("reports empty, malformed, and out-of-range input", function () {
    expect(expand(" , ", 5)).toEqual({ kind: "empty" });
    expect(expand("1, a", 5)).toEqual({ kind: "invalid", token: "a" });
    expect(expand("1-2-3", 5)).toEqual({ kind: "invalid", token: "1-2-3" });
    expect(expand("4-7", 5)).toEqual({ kind: "out-of-range", token: "4-7" });
    expect(expand("0", 5)).toEqual({ kind: "out-of-range", token: "0" });
  });
});

describe("formatPageRanges", function () {
  it("collapses consecutive pages into ranges", function () {
    expect(formatPageRanges([1, 2, 3, 5, 7, 8])).toBe("1-3, 5, 7-8");
    expect(formatPageRanges([3, 2])).toBe("3, 2");
    expect(formatPageRanges([])).toBe("");
  });
});
