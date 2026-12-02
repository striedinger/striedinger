import { describe, expect, it } from "vitest";

import { formatHex, parseColor, rgbToOklch, type Rgba } from "../shared/color";
import {
  createColorScale,
  createHarmony,
  createRandomPalette,
  formatCssVariables,
  formatPaletteJson,
  formatPaletteSvg,
  formatTailwindConfig,
  formatTailwindTheme,
  toTokenName,
} from "./palette";

function parse(input: string): Rgba {
  const color = parseColor(input);
  if (!color) throw new Error(`Could not parse ${input}`);
  return color;
}

function colorAt(colors: readonly Rgba[], index: number): Rgba {
  const color = colors[index];
  if (!color) throw new Error(`No color at ${String(index)}`);
  return color;
}

const blue = parse("#3b82f6");

describe("createHarmony", function () {
  it("rotates the OKLCH hue and keeps the base color", function () {
    const harmony = createHarmony(blue, "complementary");
    expect(formatHex(colorAt(harmony, 0))).toBe("#3b82f6");
    const baseHue = rgbToOklch(blue).h;
    const complementHue = rgbToOklch(colorAt(harmony, 1)).h;
    expect(Math.abs(((complementHue - baseHue + 360) % 360) - 180)).toBeLessThan(6);
  });

  it("returns the right number of colors for each harmony", function () {
    expect(createHarmony(blue, "triadic")).toHaveLength(3);
    expect(createHarmony(blue, "tetradic")).toHaveLength(4);
    expect(createHarmony(blue, "monochromatic")).toHaveLength(5);
  });
});

describe("createColorScale", function () {
  it("gets darker from 50 to 950", function () {
    const lightness = createColorScale(blue, false).map(function getLightness(entry) {
      return rgbToOklch(entry.color).l;
    });
    expect(lightness).toEqual(
      lightness.toSorted(function descending(a, b) {
        return b - a;
      }),
    );
    expect(lightness).toHaveLength(11);
  });

  it("can keep the base color at its nearest step", function () {
    const scale = createColorScale(blue, true);
    expect(
      scale.map(function toHex(entry) {
        return formatHex(entry.color);
      }),
    ).toContain("#3b82f6");
  });
});

describe("createRandomPalette", function () {
  it("keeps locked colors", function () {
    const palette = createRandomPalette([blue, blue], [true, false], function middle() {
      return 0.5;
    });
    expect(palette[0]).toBe(blue);
    expect(palette[1]).not.toBe(blue);
  });
});

describe("exports", function () {
  const entries = [
    { name: "500", color: blue },
    { name: "600", color: parse("#2563eb") },
  ];

  it("names tokens safely", function () {
    expect(toTokenName(" Brand Blue! ")).toBe("brand-blue");
    expect(toTokenName("***")).toBe("color");
  });

  it("writes CSS variables and Tailwind tokens", function () {
    expect(formatCssVariables(entries, "brand")).toBe(
      ":root {\n  --brand-500: #3b82f6;\n  --brand-600: #2563eb;\n}",
    );
    expect(formatTailwindTheme(entries, "brand")).toMatch(
      /^@theme \{\n {2}--color-brand-500: oklch\(/,
    );
    expect(formatTailwindConfig(entries, "brand")).toContain('500: "#3b82f6"');
  });

  it("writes JSON and SVG", function () {
    expect(JSON.parse(formatPaletteJson(entries, "brand"))).toEqual({
      brand: { "500": "#3b82f6", "600": "#2563eb" },
    });
    expect(formatPaletteSvg(entries)).toContain('width="240"');
  });
});
