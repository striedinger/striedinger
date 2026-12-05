import { describe, expect, it } from "vitest";

import {
  createSearchPattern,
  findTextMatches,
  getTextRunRect,
  toCanvasRect,
} from "./redaction-geometry";

const upright = [1, 0, 0, -1, 0, 800];

function item(text: string, x: number, y: number, size = 10) {
  return { height: size, str: text, transform: [size, 0, 0, size, x, y], width: text.length * 5 };
}

describe("createSearchPattern", function () {
  it("escapes plain text and honors case", function () {
    const pattern = createSearchPattern({ caseSensitive: false, query: "a.b", regex: false });
    expect(pattern?.test("A.B")).toBe(true);
    expect(
      createSearchPattern({ caseSensitive: false, query: "a.b", regex: false })?.test("axb"),
    ).toBe(false);
  });

  it("rejects invalid and empty-matching expressions", function () {
    expect(createSearchPattern({ caseSensitive: true, query: "(", regex: true })).toBeUndefined();
    expect(createSearchPattern({ caseSensitive: true, query: "x*", regex: true })).toBeUndefined();
  });
});

describe("findTextMatches", function () {
  it("finds matches that span text items", function () {
    const matches = findTextMatches([item("John Smith", 0, 0), item(", Jr.", 50, 0)], /Smith, J/gu);
    expect(matches).toEqual([
      {
        segments: [
          { end: 10, item: 0, start: 5 },
          { end: 3, item: 1, start: 0 },
        ],
        text: "Smith, J",
      },
    ]);
  });

  it("finds regular expression matches such as email addresses", function () {
    const matches = findTextMatches(
      [item("Mail ana@example.com or bo@x.org", 0, 0)],
      /[\w.+-]+@[\w-]+\.[\w.]+/giu,
    );
    expect(
      matches.map(function readText(match) {
        return match.text;
      }),
    ).toEqual(["ana@example.com", "bo@x.org"]);
  });
});

describe("getTextRunRect", function () {
  it("covers the matched characters on an upright page, measured from the top", function () {
    const rect = getTextRunRect(item("abcdefghij", 100, 700), 2, 5, upright, 0);
    expect(rect.left).toBe(110);
    expect(rect.width).toBe(15);
    expect(rect.top).toBe(90);
    expect(rect.height).toBe(12.5);
  });

  it("follows rotated text", function () {
    const rotated = { height: 10, str: "abcd", transform: [0, 10, -10, 0, 100, 100], width: 20 };
    const rect = getTextRunRect(rotated, 0, 4, upright, 0);
    expect(rect.left).toBe(90);
    expect(rect.width).toBe(12.5);
    expect(rect.top).toBe(680);
    expect(rect.height).toBe(20);
  });
});

describe("toCanvasRect", function () {
  it("scales outward to whole pixels and clamps to the canvas", function () {
    expect(toCanvasRect({ height: 10, left: -2, top: 1.2, width: 10.1 }, 2, 15, 100)).toEqual({
      height: 21,
      left: 0,
      top: 2,
      width: 15,
    });
  });
});
