import { describe, expect, it } from "vitest";

import {
  createGradientImage,
  createMeshCss,
  createPatternCss,
  createPatternSvg,
  createTurbulenceCss,
  getLinearGradientLine,
} from "./background-css";
import { defaultBackgroundDesign, patternTypes } from "./background-design";

const pattern = defaultBackgroundDesign.pattern;

describe("mesh and gradient CSS", function () {
  it("layers one radial gradient per mesh point that fades to the same color", function () {
    const css = createMeshCss({
      base: "#000000",
      spread: 50,
      points: [{ id: "a", x: 10, y: 20, color: "#ff0000" }],
    });
    expect(css).toBe(
      "background-color: #000000;\nbackground-image:\n  radial-gradient(at 10% 20%, #ff0000 0px, #ff000000 50%);",
    );
  });

  it("sorts stops and writes linear and radial gradients", function () {
    const stops = [
      { id: "b", color: "#0000ff", position: 100 },
      { id: "a", color: "#ff0000", position: 0 },
    ];
    expect(createGradientImage({ kind: "linear", angle: 90, stops })).toBe(
      "linear-gradient(90deg, #ff0000 0%, #0000ff 100%)",
    );
    expect(createGradientImage({ kind: "radial-circle", angle: 0, stops })).toBe(
      "radial-gradient(circle at 50% 50%, #ff0000 0%, #0000ff 100%)",
    );
  });

  it("places canvas gradient lines where CSS draws them", function () {
    const horizontal = getLinearGradientLine(90, 200, 100);
    expect(horizontal.x0).toBeCloseTo(0);
    expect(horizontal.y0).toBeCloseTo(50);
    expect(horizontal.x1).toBeCloseTo(200);
    expect(horizontal.y1).toBeCloseTo(50);
    const diagonal = getLinearGradientLine(45, 100, 100);
    expect(diagonal.x0).toBeCloseTo(0);
    expect(diagonal.y0).toBeCloseTo(100);
    expect(diagonal.x1).toBeCloseTo(100);
    expect(diagonal.y1).toBeCloseTo(0);
  });
});

describe("pattern CSS", function () {
  it("uses pure gradients for simple, unrotated patterns", function () {
    expect(createPatternCss({ ...pattern, type: "dots" })).toContain(
      "radial-gradient(circle, #5856d6 4px",
    );
    expect(createPatternCss({ ...pattern, type: "checks" })).toContain(
      "background-size: 64px 64px;",
    );
    expect(createPatternCss({ ...pattern, type: "diagonal", rotation: 10 })).toContain(
      "repeating-linear-gradient(235deg",
    );
  });

  it("falls back to an inline SVG for rotated and curved patterns", function () {
    for (const type of ["waves", "hexagons"] as const) {
      expect(createPatternCss({ ...pattern, type })).toContain('url("data:image/svg+xml,');
    }
    expect(createPatternCss({ ...pattern, type: "grid", rotation: 30 })).toContain(
      "data:image/svg+xml",
    );
  });

  it("builds a valid SVG for every pattern", function () {
    for (const type of patternTypes) {
      const svg = createPatternSvg({ ...pattern, type }, { width: 400, height: 300, unit: 2 });
      expect(svg).toMatch(
        /^<svg [^>]*width="400" height="300"><defs><pattern id="p" width="[\d.]+" height="[\d.]+"/,
      );
      expect(svg).not.toContain("NaN");
    }
  });
});

describe("noise CSS", function () {
  it("inlines a desaturated turbulence tile for monochrome noise", function () {
    const css = createTurbulenceCss({ ...defaultBackgroundDesign.noise, kind: "turbulence" });
    expect(css).toContain("feTurbulence");
    expect(css).toContain("saturate");
    expect(css).toContain("background-size: 256px 256px;");
  });
});
