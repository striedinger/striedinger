import { describe, expect, it } from "vitest";

import { formatHex, parseColor, rgbToOklch, type Rgba } from "../shared/color";
import {
  createCanvasStops,
  formatGradient,
  formatGradientCss,
  formatGradientTailwind,
  getLinearGradientLine,
  getRadialGradientRadii,
  interpolateColor,
  sortStops,
  type Gradient,
} from "./gradient";

const base: Gradient = {
  type: "linear",
  angle: 90,
  centerX: 50,
  centerY: 50,
  extent: "farthest-corner",
  shape: "ellipse",
  space: "srgb",
  hueMethod: "shorter",
  repeating: false,
  stops: [
    { id: "b", color: "#0000ff", position: 100 },
    { id: "a", color: "#ff0000", position: 0 },
  ],
};

function parse(input: string): Rgba {
  const color = parseColor(input);
  if (!color) throw new Error(`Could not parse ${input}`);
  return color;
}

describe("formatGradient", function () {
  it("writes each gradient type with sorted stops", function () {
    expect(formatGradient(base)).toBe("linear-gradient(90deg, #ff0000 0%, #0000ff 100%)");
    expect(formatGradient({ ...base, type: "radial", shape: "circle", centerX: 25 })).toBe(
      "radial-gradient(circle farthest-corner at 25% 50%, #ff0000 0%, #0000ff 100%)",
    );
    expect(formatGradient({ ...base, type: "conic", angle: 45, repeating: true })).toBe(
      "repeating-conic-gradient(from 45deg at 50% 50%, #ff0000 0%, #0000ff 100%)",
    );
  });

  it("adds the interpolation method with a fallback", function () {
    const gradient: Gradient = { ...base, space: "oklch", hueMethod: "longer" };
    expect(formatGradientCss(gradient)).toBe(
      "background: linear-gradient(90deg, #ff0000 0%, #0000ff 100%);\nbackground: linear-gradient(90deg in oklch longer hue, #ff0000 0%, #0000ff 100%);",
    );
    expect(formatGradientCss(base)).toBe(
      "background: linear-gradient(90deg, #ff0000 0%, #0000ff 100%);",
    );
  });

  it("writes a Tailwind arbitrary class without spaces", function () {
    expect(formatGradientTailwind(base)).toBe(
      "bg-[linear-gradient(90deg,#ff0000_0%,#0000ff_100%)]",
    );
  });
});

describe("sortStops", function () {
  it("never lets a position go back", function () {
    expect(
      sortStops([
        { id: "a", color: "red", position: 50 },
        { id: "b", color: "blue", position: 20 },
      ]).map(function getPosition(stop) {
        return stop.position;
      }),
    ).toEqual([20, 50]);
  });
});

describe("interpolateColor", function () {
  it("follows the hue method in OKLCH", function () {
    const red = parse("#ff0000");
    const shorter = rgbToOklch(interpolateColor(red, red, 0.5, "oklch", "shorter"));
    const longer = rgbToOklch(interpolateColor(red, red, 0.5, "oklch", "longer"));
    expect(shorter.h).toBeCloseTo(rgbToOklch(red).h, 0);
    expect(Math.abs(longer.h - rgbToOklch(red).h)).toBeGreaterThan(170);
  });

  it("mixes in sRGB", function () {
    expect(formatHex(interpolateColor(parse("#000"), parse("#fff"), 0.5, "srgb", "shorter"))).toBe(
      "#808080",
    );
  });
});

describe("createCanvasStops", function () {
  it("keeps plain sRGB stops and pads the ends", function () {
    const stops = createCanvasStops({
      ...base,
      stops: [
        { id: "a", color: "#ff0000", position: 20 },
        { id: "b", color: "#0000ff", position: 80 },
      ],
    });
    expect(stops[0]).toEqual({ offset: 0, color: "#ff0000" });
    expect(stops.at(-1)).toEqual({ offset: 1, color: "#0000ff" });
  });

  it("subdivides perceptual spaces", function () {
    expect(createCanvasStops({ ...base, space: "oklab" }, 4)).toHaveLength(5);
  });

  it("unrolls repeating stops across the whole line", function () {
    const stops = createCanvasStops({
      ...base,
      repeating: true,
      stops: [
        { id: "a", color: "#000000", position: 0 },
        { id: "b", color: "#ffffff", position: 25 },
      ],
    });
    const whites = stops.filter(function isWhiteEnd(entry) {
      return entry.color === "#ffffff";
    });
    expect(whites.length).toBeGreaterThanOrEqual(4);
    const offsets = stops.map(function getOffset(entry) {
      return entry.offset;
    });
    expect(Math.min(...offsets)).toBeGreaterThanOrEqual(0);
    expect(Math.max(...offsets)).toBeLessThanOrEqual(1);
  });
});

describe("geometry", function () {
  it("spans a 90deg line across the width", function () {
    const line = getLinearGradientLine(90, 200, 100);
    expect(line.x0).toBeCloseTo(0);
    expect(line.x1).toBeCloseTo(200);
    expect(line.y0).toBeCloseTo(50);
  });

  it("sizes radial shapes by extent", function () {
    expect(
      getRadialGradientRadii(
        { centerX: 50, centerY: 50, extent: "closest-side", shape: "circle" },
        200,
        100,
      ),
    ).toEqual({ radiusX: 50, radiusY: 50 });
    const corner = getRadialGradientRadii(
      { centerX: 50, centerY: 50, extent: "farthest-corner", shape: "ellipse" },
      200,
      100,
    );
    expect(corner.radiusX).toBeCloseTo(100 * Math.SQRT2);
    expect(corner.radiusY).toBeCloseTo(50 * Math.SQRT2);
  });
});
