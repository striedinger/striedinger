import { describe, expect, it } from "vitest";

import { parsePageRange } from "./page-range";

describe("parsePageRange", function () {
  it("selects every page when the selection is empty", function () {
    expect(parsePageRange("  ", 3)).toEqual([0, 1, 2]);
  });

  it("reads single pages, ranges, and open ends into sorted unique indexes", function () {
    expect(parsePageRange("8-, 1-3, 5, 2", 9)).toEqual([0, 1, 2, 4, 7, 8]);
  });

  it("reads a descending range as the same pages", function () {
    expect(parsePageRange("3-1", 5)).toEqual([0, 1, 2]);
  });

  it("accepts an open start and en dashes", function () {
    expect(parsePageRange("-2, 4 – 5", 5)).toEqual([0, 1, 3, 4]);
  });

  it("rejects pages the document does not have and malformed input", function () {
    expect(parsePageRange("0", 5)).toBeUndefined();
    expect(parsePageRange("4-9", 5)).toBeUndefined();
    expect(parsePageRange("a", 5)).toBeUndefined();
  });
});
