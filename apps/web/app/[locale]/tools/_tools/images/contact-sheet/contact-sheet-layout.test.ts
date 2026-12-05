import { describe, expect, it } from "vitest";

import { computeContactSheet, fitInCell, type ContactSheetOptions } from "./contact-sheet-layout";

const options: ContactSheetOptions = {
  captionLines: 0,
  columns: 3,
  gap: 10,
  hasTitle: false,
  padding: 20,
  perSheet: 0,
  thumbnailSize: 100,
};

const roomyLimits = { maxArea: 100_000_000, maxSide: 20_000 };

describe("computeContactSheet", function () {
  it("puts every image on one sheet in rows", function () {
    const [page, ...rest] = computeContactSheet(7, options, roomyLimits);
    expect(rest).toHaveLength(0);
    expect(page?.width).toBe(20 * 2 + 3 * 100 + 2 * 10);
    expect(page?.height).toBe(20 * 2 + 3 * 100 + 2 * 10);
    expect(page?.cells[4]).toMatchObject({ index: 4, x: 130, y: 130 });
  });

  it("reserves room for captions and a title", function () {
    const [page] = computeContactSheet(
      3,
      { ...options, captionLines: 2, hasTitle: true },
      roomyLimits,
    );
    expect(page?.cells[0]).toMatchObject({ captionY: 168, y: 62 });
    expect(page?.height).toBe(218);
  });

  it("splits sheets at the chosen count and continues the numbering", function () {
    const pages = computeContactSheet(10, { ...options, perSheet: 4 }, roomyLimits);
    expect(
      pages.map(function countCells(page) {
        return page.cells.length;
      }),
    ).toEqual([4, 4, 2]);
    expect(pages[2]?.cells[0]?.index).toBe(8);
  });

  it("splits sheets that would exceed the canvas limits", function () {
    const pages = computeContactSheet(30, options, { maxArea: 100_000_000, maxSide: 400 });
    for (const page of pages) expect(page.height).toBeLessThanOrEqual(400);
    expect(
      pages.reduce(function countCells(total, page) {
        return total + page.cells.length;
      }, 0),
    ).toBe(30);
  });
});

describe("fitInCell", function () {
  it("centers a scaled-down image in its cell", function () {
    expect(fitInCell({ width: 400, height: 200 }, { size: 100, x: 0, y: 0 })).toEqual({
      height: 50,
      width: 100,
      x: 0,
      y: 25,
    });
  });

  it("does not enlarge small images", function () {
    expect(fitInCell({ width: 40, height: 20 }, { size: 100, x: 10, y: 10 })).toEqual({
      height: 20,
      width: 40,
      x: 40,
      y: 50,
    });
  });
});
