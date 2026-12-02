import { describe, expect, it } from "vitest";

import { buildPageText, findTextMatches, foldForSearch, getMatchRectangles } from "./search-text";

function run(str: string, x: number, width: number, hasEOL = false) {
  return { hasEOL, str, transform: [10, 0, 0, 10, x, 100], width };
}

describe("findTextMatches", () => {
  const pages = [
    buildPageText([run("Résumé of the", 0, 130, true), run("annual report", 0, 130)]),
    buildPageText([run("RESUME", 0, 60)]),
  ];

  it("ignores case and accents", () => {
    expect(findTextMatches(pages, "resume")).toEqual([
      { end: 6, pageIndex: 0, start: 0 },
      { end: 6, pageIndex: 1, start: 0 },
    ]);
  });

  it("matches phrases across line ends", () => {
    expect(findTextMatches(pages, "the  annual")).toHaveLength(1);
  });

  it("returns nothing for blank queries", () => {
    expect(findTextMatches(pages, "   ")).toEqual([]);
  });

  it("keeps positions aligned with the original text", () => {
    expect(foldForSearch("Ǆx").length).toBe("Ǆx".length);
  });
});

describe("getMatchRectangles", () => {
  it("covers the matched part of each run", () => {
    const page = buildPageText([run("abcd", 0, 40, true), run("efgh", 0, 40)]);
    const rectangles = getMatchRectangles(page, { end: 7, start: 2 });
    expect(rectangles).toHaveLength(2);
    expect(rectangles[0]?.[0]).toBeCloseTo(20);
    expect(rectangles[0]?.[2]).toBeCloseTo(40);
    expect(rectangles[1]?.[2]).toBeCloseTo(20);
    expect(rectangles[1]?.[1]).toBeCloseTo(97.5);
    expect(rectangles[1]?.[3]).toBeCloseTo(108.5);
  });
});
