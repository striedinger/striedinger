import { describe, expect, it } from "vitest";

import {
  findContentBounds,
  getResizeTransform,
  growBox,
  mirrorMargins,
  shrinkBox,
  toUserMargins,
} from "./page-boxes";

const margins = { bottom: 2, left: 4, right: 3, top: 1 };

describe("toUserMargins", function () {
  it("keeps margins on an upright page", function () {
    expect(toUserMargins(margins, 0)).toEqual(margins);
  });

  it("turns the displayed top into the left edge of a page rotated a quarter turn", function () {
    expect(toUserMargins(margins, 90)).toEqual({ bottom: 4, left: 1, right: 2, top: 3 });
  });

  it("swaps opposite edges on an upside-down page", function () {
    expect(toUserMargins(margins, 180)).toEqual({ bottom: 1, left: 3, right: 4, top: 2 });
  });

  it("turns the displayed top into the right edge at three quarter turns", function () {
    expect(toUserMargins(margins, 270)).toEqual({ bottom: 3, left: 2, right: 1, top: 4 });
  });
});

describe("box changes", function () {
  const box = { height: 100, width: 50, x: 10, y: 20 };

  it("shrinks a crop box from each side", function () {
    expect(shrinkBox(box, margins)).toEqual({ height: 97, width: 43, x: 14, y: 22 });
  });

  it("refuses a crop that leaves nothing", function () {
    expect(shrinkBox(box, { bottom: 60, left: 0, right: 0, top: 60 })).toBeUndefined();
  });

  it("grows a box outward for binding margins", function () {
    expect(growBox(box, margins)).toEqual({ height: 103, width: 57, x: 6, y: 18 });
  });

  it("mirrors left and right margins for facing pages", function () {
    expect(mirrorMargins(margins)).toEqual({ bottom: 2, left: 3, right: 4, top: 1 });
  });
});

describe("getResizeTransform", function () {
  it("fits a Letter page on A4 centered vertically", function () {
    const transform = getResizeTransform(
      { height: 792, width: 612, x: 0, y: 0 },
      0,
      { height: 842, width: 595 },
      "fit",
      true,
    );
    expect(transform.width).toBe(595);
    expect(transform.scale).toBeCloseTo(595 / 612);
    expect(transform.translateX).toBeCloseTo(0);
    expect(transform.translateY).toBeCloseTo((842 - 792 * (595 / 612)) / 2);
  });

  it("fills the paper and turns it to match a landscape page", function () {
    const transform = getResizeTransform(
      { height: 100, width: 200, x: 50, y: 0 },
      0,
      { height: 400, width: 300 },
      "fill",
      true,
    );
    expect([transform.width, transform.height]).toEqual([400, 300]);
    expect(transform.scale).toBe(3);
    expect(transform.translateX).toBe(-100 - 150);
    expect(transform.translateY).toBe(0);
  });

  it("swaps the user-space size for a page rotated a quarter turn", function () {
    const transform = getResizeTransform(
      { height: 100, width: 200, x: 0, y: 0 },
      90,
      { height: 400, width: 200 },
      "fit",
      false,
    );
    expect([transform.width, transform.height]).toEqual([400, 200]);
  });
});

describe("findContentBounds", function () {
  it("finds the box around dark pixels", function () {
    const pixels = new Uint8ClampedArray(4 * 4 * 4).fill(255);
    pixels.set([0, 0, 0, 255], (1 * 4 + 2) * 4);
    pixels.set([10, 10, 10, 255], (2 * 4 + 1) * 4);
    expect(findContentBounds(pixels, 4, 4)).toEqual({ bottom: 3, left: 1, right: 3, top: 1 });
  });

  it("reports a blank page", function () {
    expect(findContentBounds(new Uint8ClampedArray(16).fill(255), 2, 2)).toBeUndefined();
  });
});
