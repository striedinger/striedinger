import { describe, expect, it } from "vitest";

import {
  createBoxShadowPreset,
  createTextShadowPreset,
  formatBoxShadow,
  formatShadowColor,
  formatTailwindArbitrary,
  formatTextShadow,
} from "./shadow";

const layer = {
  id: "a",
  x: 0,
  y: 4,
  blur: 12,
  spread: -2,
  color: "#000000",
  opacity: 0.25,
  inset: false,
};

describe("formatBoxShadow", function () {
  it("writes layers in order with unitless zeros", function () {
    expect(
      formatBoxShadow([layer, { ...layer, id: "b", inset: true, color: "#ff0000", opacity: 1 }]),
    ).toBe("0 4px 12px -2px rgba(0, 0, 0, 0.25), inset 0 4px 12px -2px rgba(255, 0, 0, 1)");
    expect(formatBoxShadow([])).toBe("none");
  });
});

describe("formatTextShadow", function () {
  it("ignores spread and inset", function () {
    expect(formatTextShadow([{ ...layer, inset: true }])).toBe("0 4px 12px rgba(0, 0, 0, 0.25)");
  });
});

describe("formatTailwindArbitrary", function () {
  it("replaces spaces with underscores", function () {
    expect(formatTailwindArbitrary("shadow", formatBoxShadow([layer]))).toBe(
      "shadow-[0_4px_12px_-2px_rgba(0,0,0,0.25)]",
    );
  });
});

describe("presets", function () {
  it("derives neumorphic shadows from the background", function () {
    const [dark, light] = createBoxShadowPreset("neumorphic", "#e0e5ec");
    expect(dark?.x).toBeGreaterThan(0);
    expect(light?.x).toBeLessThan(0);
    expect(dark?.color).not.toBe(light?.color);
  });

  it("builds text effects from the accent color", function () {
    expect(createTextShadowPreset("outline", "#123456")).toHaveLength(8);
    expect(createTextShadowPreset("extruded", "#123456")[0]?.color).toBe("#123456");
  });

  it("formats colors as rgba", function () {
    expect(formatShadowColor("#fff", 0.5)).toBe("rgba(255, 255, 255, 0.5)");
  });
});
