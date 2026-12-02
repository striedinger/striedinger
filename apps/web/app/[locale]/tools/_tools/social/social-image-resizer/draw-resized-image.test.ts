import { describe, expect, it } from "vitest";

import { getProfileLayout } from "./draw-resized-image";

describe("getProfileLayout", function () {
  it("fills the whole picture when there is no ring", function () {
    expect(getProfileLayout(800, 0)).toEqual({
      center: 400,
      ringThickness: 0,
      ringRadius: 400,
      photoRadius: 400,
    });
  });

  it("keeps the ring inside the picture and the photo inside the ring", function () {
    const layout = getProfileLayout(1000, 0.05);
    expect(layout.ringThickness).toBe(50);
    expect(layout.ringRadius + layout.ringThickness / 2).toBe(500);
    expect(layout.photoRadius).toBe(450);
  });

  it("caps very thick rings", function () {
    expect(getProfileLayout(400, 0.9).ringThickness).toBeCloseTo(80);
  });
});
