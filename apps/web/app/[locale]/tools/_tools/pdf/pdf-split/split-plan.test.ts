import { describe, expect, it } from "vitest";

import { splitAtStarts, splitByRanges, splitBySize, splitEvery } from "./split-plan";

function pagesOf(parts: ReadonlyArray<{ pages: number[] }>) {
  return parts.map(function getPages(part) {
    return part.pages;
  });
}

describe("split plans", function () {
  it("splits every N pages with a shorter last part", function () {
    expect(pagesOf(splitEvery(5, 2))).toEqual([[1, 2], [3, 4], [5]]);
    expect(pagesOf(splitEvery(3, 1))).toEqual([[1], [2], [3]]);
  });

  it("makes one part per range", function () {
    expect(splitByRanges("1-2, 3-", 4)).toEqual({
      ok: true,
      parts: [{ pages: [1, 2] }, { pages: [3, 4] }],
    });
    expect(splitByRanges("5", 4).ok).toBe(false);
  });

  it("starts parts at bookmarks and keeps pages before the first", function () {
    expect(
      splitAtStarts(6, [
        { pageNumber: 4, title: "Two" },
        { pageNumber: 2, title: "One" },
        { pageNumber: 4, title: "Two again" },
      ]),
    ).toEqual([
      { pages: [1] },
      { pages: [2, 3], title: "One" },
      { pages: [4, 5, 6], title: "Two" },
    ]);
  });

  it("packs pages under a size target, counting shared resources once", function () {
    const logo = new Map([["logo", 4_000]]);
    const weights = [
      { contentBytes: 1_000, resources: logo },
      { contentBytes: 1_000, resources: logo },
      { contentBytes: 1_000, resources: logo },
      { contentBytes: 20_000, resources: new Map() },
    ];
    expect(pagesOf(splitBySize(weights, 9_000))).toEqual([[1, 2, 3], [4]]);
    expect(pagesOf(splitBySize(weights, 7_000))).toEqual([[1, 2], [3], [4]]);
  });
});
