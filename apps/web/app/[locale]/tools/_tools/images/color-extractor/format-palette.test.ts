import { describe, expect, it } from "vitest";

import { formatPalette } from "./format-palette";

const palette = [
  { color: [255, 0, 0] as const, share: 0.6 },
  { color: [0, 0, 255] as const, share: 0.4 },
];

describe("formatPalette", function () {
  it("writes CSS custom properties and a Tailwind 4 theme", function () {
    expect(formatPalette(palette, "css")).toBe(
      ":root {\n  --palette-1: #ff0000;\n  --palette-2: #0000ff;\n}",
    );
    expect(formatPalette(palette, "tailwind4")).toContain("--color-palette-2: #0000ff;");
  });

  it("writes a Tailwind 3 config that evaluates to the colors", function () {
    const commonJsModule = { exports: {} as unknown };
    // oxlint-disable-next-line typescript/no-implied-eval -- Evaluates the generated config to prove it is valid JavaScript.
    const evaluateConfig = new Function("module", formatPalette(palette, "tailwind3")) as (
      target: typeof commonJsModule,
    ) => void;
    evaluateConfig(commonJsModule);
    expect(commonJsModule.exports).toEqual({
      theme: { extend: { colors: { palette: { 1: "#ff0000", 2: "#0000ff" } } } },
    });
  });

  it("writes JSON with every notation and the share", function () {
    expect(JSON.parse(formatPalette(palette, "json"))).toEqual([
      { hex: "#ff0000", rgb: [255, 0, 0], hsl: [0, 100, 50], share: 0.6 },
      { hex: "#0000ff", rgb: [0, 0, 255], hsl: [240, 100, 50], share: 0.4 },
    ]);
  });
});
