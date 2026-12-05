import { describe, expect, it } from "vitest";

import {
  compressCorners,
  createBlobPoints,
  createBlobRadii,
  createSmoothClosedPath,
  formatBlobSvg,
  formatBorderRadius,
  uniformRadii,
} from "./border-radius";

describe("compressCorners", function () {
  it("uses the shortest shorthand", function () {
    expect(compressCorners(["1px", "1px", "1px", "1px"])).toBe("1px");
    expect(compressCorners(["1px", "2px", "1px", "2px"])).toBe("1px 2px");
    expect(compressCorners(["1px", "2px", "3px", "2px"])).toBe("1px 2px 3px");
    expect(compressCorners(["1px", "2px", "3px", "4px"])).toBe("1px 2px 3px 4px");
  });
});

describe("formatBorderRadius", function () {
  it("writes circular corners without a slash", function () {
    expect(formatBorderRadius(uniformRadii(12), "px")).toBe("12px");
    expect(formatBorderRadius(uniformRadii(0), "%")).toBe("0");
  });

  it("writes elliptical corners with a slash", function () {
    expect(
      formatBorderRadius(
        {
          topLeft: { x: 30, y: 70 },
          topRight: { x: 70, y: 30 },
          bottomRight: { x: 30, y: 70 },
          bottomLeft: { x: 70, y: 30 },
        },
        "%",
      ),
    ).toBe("30% 70% / 70% 30%");
  });
});

describe("createBlobRadii", function () {
  it("keeps opposite radii summing to 100%", function () {
    let seed = 0.1;
    const radii = createBlobRadii(function nextRandom() {
      seed = (seed * 9301 + 0.49297) % 1;
      return seed;
    }, 1);
    expect(radii.topLeft.x + radii.topRight.x).toBe(100);
    expect(radii.bottomRight.x + radii.bottomLeft.x).toBe(100);
    expect(radii.topLeft.y + radii.bottomLeft.y).toBe(100);
    expect(radii.topRight.y + radii.bottomRight.y).toBe(100);
  });

  it("is a circle without complexity", function () {
    expect(formatBorderRadius(createBlobRadii(Math.random, 0), "%")).toBe("50%");
  });
});

describe("blob paths", function () {
  it("closes a smooth path through every point", function () {
    const points = createBlobPoints(6, 0, function noRandom() {
      return 0;
    });
    expect(points).toHaveLength(6);
    const path = createSmoothClosedPath(points);
    expect(path.startsWith("M 190 100 C")).toBe(true);
    expect(path.endsWith("190 100 Z")).toBe(true);
    expect(path.match(/C /g)).toHaveLength(6);
    expect(formatBlobSvg(path, "#ff0000")).toContain('fill="#ff0000"');
  });
});
