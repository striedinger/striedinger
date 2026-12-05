import { describe, expect, it } from "vitest";

import {
  deletePages,
  duplicatePages,
  getParityIds,
  getRangeIds,
  getRangeStringIds,
  measureInkRatio,
  movePages,
  reversePages,
  rotatePages,
  shiftPages,
  type OrganizerPage,
} from "./organize-pages";

function createPages(count: number): OrganizerPage[] {
  return Array.from({ length: count }, function createPage(_, index) {
    return {
      id: `p${index + 1}`,
      rotation: 0,
      source: { kind: "pdf", documentId: "a", pageNumber: index + 1 },
    };
  });
}

function ids(pages: readonly OrganizerPage[]) {
  return pages.map(function getId(page) {
    return page.id;
  });
}

describe("page operations", function () {
  it("rotates only the chosen pages and wraps around", function () {
    const rotated = rotatePages(
      rotatePages(createPages(2), new Set(["p1"]), -90),
      new Set(["p1"]),
      -90,
    );
    expect(
      rotated.map(function getRotation(page) {
        return page.rotation;
      }),
    ).toEqual([180, 0]);
  });

  it("deletes and duplicates pages", function () {
    const pages = createPages(3);
    expect(ids(deletePages(pages, new Set(["p2"])))).toEqual(["p1", "p3"]);
    let counter = 0;
    const duplicated = duplicatePages(pages, new Set(["p1", "p3"]), function createId() {
      counter += 1;
      return `c${counter}`;
    });
    expect(ids(duplicated.pages)).toEqual(["p1", "c1", "p2", "p3", "c2"]);
    expect([...duplicated.copies]).toEqual(["c1", "c2"]);
  });

  it("moves a selection as a block to a drop position", function () {
    const pages = createPages(5);
    expect(ids(movePages(pages, new Set(["p4", "p5"]), 1))).toEqual(["p1", "p4", "p5", "p2", "p3"]);
    expect(ids(movePages(pages, new Set(["p1", "p2"]), 5))).toEqual(["p3", "p4", "p5", "p1", "p2"]);
    expect(ids(movePages(pages, new Set(["p1"]), 3))).toEqual(["p2", "p3", "p1", "p4", "p5"]);
  });

  it("shifts a selection one place and stops at the ends", function () {
    const pages = createPages(4);
    expect(ids(shiftPages(pages, new Set(["p2", "p3"]), 1))).toEqual(["p1", "p4", "p2", "p3"]);
    expect(ids(shiftPages(pages, new Set(["p2"]), -1))).toEqual(["p2", "p1", "p3", "p4"]);
    expect(ids(shiftPages(pages, new Set(["p1"]), -1))).toEqual(["p1", "p2", "p3", "p4"]);
  });

  it("reverses everything or only the chosen pages in place", function () {
    const pages = createPages(4);
    expect(ids(reversePages(pages, new Set()))).toEqual(["p4", "p3", "p2", "p1"]);
    expect(ids(reversePages(pages, new Set(["p1", "p3"])))).toEqual(["p3", "p2", "p1", "p4"]);
  });
});

describe("selection helpers", function () {
  it("selects ranges, parity, and range strings by position", function () {
    const pages = createPages(6);
    expect([...getRangeIds(pages, "p5", "p3")]).toEqual(["p3", "p4", "p5"]);
    expect([...getParityIds(pages, "odd")]).toEqual(["p1", "p3", "p5"]);
    expect([...getParityIds(pages, "even")]).toEqual(["p2", "p4", "p6"]);
    const fromString = getRangeStringIds(pages, "1-2, 6");
    expect(fromString).toEqual({ ok: true, ids: new Set(["p1", "p2", "p6"]) });
    expect(getRangeStringIds(pages, "9").ok).toBe(false);
  });
});

describe("measureInkRatio", function () {
  it("counts dark pixels and treats transparency as paper", function () {
    const pixels = new Uint8ClampedArray([
      255, 255, 255, 255, 0, 0, 0, 255, 10, 10, 10, 0, 240, 240, 240, 255,
    ]);
    expect(measureInkRatio(pixels)).toBe(0.25);
  });
});
