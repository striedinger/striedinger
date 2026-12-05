import { describe, expect, it } from "vitest";

import { layoutImagePage, pixelsToPoints } from "./image-page-layout";

describe("layoutImagePage", function () {
  it("sizes the page to the image plus margins", function () {
    expect(
      layoutImagePage(400, 300, { fit: "fit", margin: 10, orientation: "auto", pageSize: "fit" }),
    ).toEqual({
      clip: false,
      height: 300,
      pageHeight: 320,
      pageWidth: 420,
      width: 400,
      x: 10,
      y: 10,
    });
  });

  it("turns paper to match wide images and centers the fitted image", function () {
    const layout = layoutImagePage(1000, 500, {
      fit: "fit",
      margin: 0,
      orientation: "auto",
      pageSize: "Letter",
    });
    expect([layout.pageWidth, layout.pageHeight]).toEqual([792, 612]);
    expect(layout.width).toBe(792);
    expect(layout.height).toBe(396);
    expect(layout.y).toBe(108);
  });

  it("covers the area and clips when filling", function () {
    const layout = layoutImagePage(1000, 500, {
      fit: "fill",
      margin: 36,
      orientation: "portrait",
      pageSize: "Letter",
    });
    expect(layout.clip).toBe(true);
    expect(layout.height).toBe(720);
    expect(layout.width).toBe(1440);
  });

  it("treats pixels as 96 per inch", function () {
    expect(pixelsToPoints(96)).toBe(72);
  });
});
