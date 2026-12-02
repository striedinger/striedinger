import { describe, expect, it } from "vitest";

import {
  fitInCell,
  getBookletSides,
  getCellOrder,
  getCreepShift,
  getGrid,
  getRotatedPlacement,
} from "./imposition-layout";

describe("getGrid", function () {
  it("lays two and six pages along the sheet's long side", function () {
    expect(getGrid(2, true)).toEqual({ columns: 2, rows: 1 });
    expect(getGrid(2, false)).toEqual({ columns: 1, rows: 2 });
    expect(getGrid(6, true)).toEqual({ columns: 3, rows: 2 });
    expect(getGrid(16, false)).toEqual({ columns: 4, rows: 4 });
  });
});

describe("getCellOrder", function () {
  it("reads across rows in Z order and down columns in N order", function () {
    expect(getCellOrder(2, 2, "z")).toEqual([
      { column: 0, row: 0 },
      { column: 1, row: 0 },
      { column: 0, row: 1 },
      { column: 1, row: 1 },
    ]);
    expect(getCellOrder(2, 2, "n")).toEqual([
      { column: 0, row: 0 },
      { column: 0, row: 1 },
      { column: 1, row: 0 },
      { column: 1, row: 1 },
    ]);
  });
});

describe("getBookletSides", function () {
  it("imposes eight pages on two sheets in saddle-stitch order", function () {
    expect(
      getBookletSides(8).map(function pagesOnSide(side) {
        return [side.left, side.right];
      }),
    ).toEqual([
      [7, 0],
      [1, 6],
      [5, 2],
      [3, 4],
    ]);
  });

  it("pads to a multiple of four with blanks at the back", function () {
    expect(
      getBookletSides(5).map(function pagesOnSide(side) {
        return [side.left, side.right];
      }),
    ).toEqual([
      [null, 0],
      [1, null],
      [null, 2],
      [3, 4],
    ]);
  });

  it("uses every page exactly once", function () {
    const pages = getBookletSides(12).flatMap(function pagesOnSide(side) {
      return [side.left, side.right];
    });
    expect(
      pages.map(Number).toSorted(function compareIndexes(left, right) {
        return left - right;
      }),
    ).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]);
  });
});

describe("getCreepShift", function () {
  it("shifts inner sheets more than outer ones", function () {
    expect(getCreepShift(0, 3, 2)).toBe(0);
    expect(getCreepShift(1, 3, 2)).toBe(1);
    expect(getCreepShift(2, 3, 2)).toBe(2);
    expect(getCreepShift(0, 1, 2)).toBe(0);
  });
});

describe("fitInCell", function () {
  it("keeps proportions and centers the leftover space", function () {
    expect(fitInCell(100, 200, 100, 100)).toEqual({
      height: 100,
      offsetX: 25,
      offsetY: 0,
      scale: 0.5,
      width: 50,
    });
  });
});

describe("getRotatedPlacement", function () {
  it("moves the origin so a rotated page still starts at the cell corner", function () {
    expect(getRotatedPlacement(100, 200, 0, 1, 10, 20)).toEqual({ rotate: 0, x: 10, y: 20 });
    expect(getRotatedPlacement(100, 200, 90, 1, 10, 20)).toEqual({ rotate: -90, x: 10, y: 120 });
    expect(getRotatedPlacement(100, 200, 180, 1, 10, 20)).toEqual({ rotate: 180, x: 110, y: 220 });
    expect(getRotatedPlacement(100, 200, 270, 0.5, 10, 20)).toEqual({ rotate: 90, x: 110, y: 20 });
  });
});
