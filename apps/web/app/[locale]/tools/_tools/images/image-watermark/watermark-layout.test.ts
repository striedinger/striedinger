import { describe, expect, it } from "vitest";

import { defaultWatermarkSettings, getWatermarkCenters } from "./watermark-layout";

const image = { width: 1000, height: 600 };
const textBox = { width: 200, height: 40 };

describe("getWatermarkCenters", function () {
  it("places a single mark at its anchor inside the margin", function () {
    expect(getWatermarkCenters(image, textBox, { ...defaultWatermarkSettings, margin: 2 })).toEqual(
      [{ x: 880, y: 560 }],
    );
  });

  it("keeps a rotated single mark inside the image", function () {
    const [center] = getWatermarkCenters(image, textBox, {
      ...defaultWatermarkSettings,
      anchor: "top-left",
      margin: 0,
      rotation: 90,
    });
    expect(center?.x).toBeCloseTo(20);
    expect(center?.y).toBeCloseTo(100);
  });

  it("tiles marks over the whole image at any rotation", function () {
    for (const rotation of [0, -30, 45]) {
      const centers = getWatermarkCenters(image, textBox, {
        ...defaultWatermarkSettings,
        layout: "tiled",
        rotation,
      });
      for (const corner of [
        { x: 0, y: 0 },
        { x: 1000, y: 600 },
        { x: 500, y: 300 },
      ]) {
        const nearest = Math.min(
          ...centers.map(function measureDistance(center) {
            return Math.hypot(center.x - corner.x, center.y - corner.y);
          }),
        );
        expect(nearest).toBeLessThan(250);
      }
    }
  });
});
