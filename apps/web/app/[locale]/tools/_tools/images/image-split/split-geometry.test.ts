import { describe, expect, it } from "vitest";

import { computeTiles, createTileName, getSplitRegion, type SplitOptions } from "./split-geometry";

const gridOptions: SplitOptions = {
  columns: 3,
  mode: "grid",
  rows: 1,
  squareTiles: false,
  tileHeight: 100,
  tileWidth: 100,
};

describe("computeTiles", function () {
  it("divides a grid evenly and spreads leftover pixels", function () {
    const tiles = computeTiles(100, 50, gridOptions);
    expect(
      tiles.map(function toWidth(tile) {
        return tile.width;
      }),
    ).toEqual([33, 34, 33]);
    expect(
      tiles.reduce(function sumWidths(total, tile) {
        return total + tile.width;
      }, 0),
    ).toBe(100);
  });

  it("lists tiles in reading order", function () {
    const tiles = computeTiles(300, 200, { ...gridOptions, rows: 2 });
    expect(
      tiles.map(function toPosition(tile) {
        return [tile.row, tile.column];
      }),
    ).toEqual([
      [0, 0],
      [0, 1],
      [0, 2],
      [1, 0],
      [1, 1],
      [1, 2],
    ]);
  });

  it("crops the center so grid cells are square", function () {
    const options = { ...gridOptions, rows: 3, squareTiles: true };
    expect(getSplitRegion(1000, 1200, options)).toEqual({ x: 0, y: 100, width: 999, height: 999 });
    for (const tile of computeTiles(1000, 1200, options)) {
      expect(tile.width).toBe(tile.height);
    }
  });

  it("cuts fixed-size tiles with smaller ones at the edges", function () {
    const tiles = computeTiles(250, 120, { ...gridOptions, mode: "tile" });
    expect(tiles).toHaveLength(6);
    expect(tiles.at(-1)).toEqual({ column: 2, height: 20, row: 1, width: 50, x: 200, y: 100 });
  });

  it("refuses to cut more tiles than the limit", function () {
    expect(
      computeTiles(10_000, 10_000, { ...gridOptions, mode: "tile", tileHeight: 10, tileWidth: 10 }),
    ).toEqual([]);
  });
});

describe("createTileName", function () {
  const tile = { column: 0, height: 10, row: 0, width: 10, x: 0, y: 0 };

  it("numbers tiles from the first in reading order", function () {
    expect(createTileName("photo", tile, 0, 12, "reading", "png")).toBe("photo-01-r1c1.png");
  });

  it("numbers tiles from the last in posting order", function () {
    expect(createTileName("photo", tile, 0, 9, "posting", "jpg")).toBe("photo-9-r1c1.jpg");
  });
});
