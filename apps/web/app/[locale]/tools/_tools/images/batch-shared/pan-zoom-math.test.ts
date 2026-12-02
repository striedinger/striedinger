import { describe, expect, it } from "vitest";

import { centerContent, clampPan, getFitScale, zoomAround } from "./pan-zoom-math";

const limits = { max: 8, min: 0.1 };

describe("pan and zoom math", function () {
  it("fits, fills, or shows pixels 1:1", function () {
    const content = { width: 2000, height: 1000 };
    const viewport = { width: 500, height: 500 };
    expect(getFitScale(content, viewport, "fit")).toBe(0.25);
    expect(getFitScale(content, viewport, "fill")).toBe(0.5);
    expect(getFitScale(content, viewport, "actual")).toBe(1);
  });

  it("centers content", function () {
    expect(centerContent({ width: 100, height: 50 }, { width: 300, height: 300 }, 2)).toEqual({
      scale: 2,
      x: 50,
      y: 100,
    });
  });

  it("keeps the point under the cursor fixed while zooming", function () {
    const state = { scale: 1, x: 10, y: 20 };
    const point = { x: 110, y: 70 };
    const zoomed = zoomAround(state, 2, point, limits);
    const contentPoint = {
      x: (point.x - state.x) / state.scale,
      y: (point.y - state.y) / state.scale,
    };
    expect(zoomed.scale).toBe(2);
    expect(zoomed.x + contentPoint.x * zoomed.scale).toBeCloseTo(point.x);
    expect(zoomed.y + contentPoint.y * zoomed.scale).toBeCloseTo(point.y);
  });

  it("stops at the zoom limits", function () {
    expect(zoomAround({ scale: 6, x: 0, y: 0 }, 4, { x: 0, y: 0 }, limits).scale).toBe(8);
  });

  it("keeps large content covering the viewport and centers small content", function () {
    const viewport = { width: 100, height: 100 };
    expect(clampPan({ scale: 2, x: 50, y: -500 }, { width: 100, height: 100 }, viewport)).toEqual({
      scale: 2,
      x: 0,
      y: -100,
    });
    expect(clampPan({ scale: 1, x: 70, y: 0 }, { width: 50, height: 100 }, viewport).x).toBe(25);
  });
});
