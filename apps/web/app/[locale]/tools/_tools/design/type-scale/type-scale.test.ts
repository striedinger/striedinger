import { describe, expect, it } from "vitest";

import {
  createTypeScale,
  formatStepSize,
  formatTypeScaleCss,
  formatTypeScaleTailwindConfig,
  formatTypeScaleTailwindTheme,
  getStepName,
  goldenRatio,
  splitGoldenRatio,
  suggestLineHeight,
  type TypeScaleStep,
} from "./type-scale";

function stepAt(steps: readonly TypeScaleStep[], index: number): TypeScaleStep {
  const step = steps[index];
  if (!step) throw new Error(`No step at ${String(index)}`);
  return step;
}

describe("createTypeScale", function () {
  const steps = createTypeScale({ baseSize: 16, ratio: 1.25, stepsUp: 3, stepsDown: 2 });

  it("multiplies by the ratio from largest to smallest", function () {
    expect(
      steps.map(function describeStep(step) {
        return [step.name, Math.round(step.size * 100) / 100];
      }),
    ).toEqual([
      ["2xl", 31.25],
      ["xl", 25],
      ["lg", 20],
      ["base", 16],
      ["sm", 12.8],
      ["xs", 10.24],
    ]);
  });

  it("names steps like Tailwind", function () {
    expect([getStepName(5), getStepName(-3), getStepName(-4)]).toEqual(["4xl", "2xs", "3xs"]);
  });

  it("tightens line height for larger text", function () {
    expect(suggestLineHeight(16)).toBe(1.6);
    expect(suggestLineHeight(64)).toBe(1.3);
    expect(suggestLineHeight(200)).toBe(1.1);
  });

  it("formats rem, px, and fluid sizes", function () {
    const base = stepAt(steps, 3);
    expect(formatStepSize(base, { unit: "rem", rootSize: 16 })).toBe("1rem");
    expect(formatStepSize(base, { unit: "px", rootSize: 16 })).toBe("16px");
    const minScale = createTypeScale({ baseSize: 14, ratio: 1.2, stepsUp: 3, stepsDown: 2 });
    expect(
      formatStepSize(stepAt(steps, 0), {
        unit: "rem",
        rootSize: 16,
        fluid: { minScale, minViewport: 320, maxViewport: 1280 },
      }),
    ).toMatch(/^clamp\(1\.512rem, .+vw, 1\.9531rem\)$/);
  });

  it("exports CSS variables and Tailwind", function () {
    const options = { unit: "rem", rootSize: 16 } as const;
    expect(formatTypeScaleCss(steps, options)).toContain("--font-size-xl: 1.5625rem;");
    expect(formatTypeScaleTailwindTheme(steps, options)).toContain(
      "--text-base--line-height: 1.6;",
    );
    expect(formatTypeScaleTailwindConfig(steps, options)).toContain('"2xl": ["1.9531rem"');
  });
});

describe("splitGoldenRatio", function () {
  it("splits a size into golden parts", function () {
    const split = splitGoldenRatio(100);
    expect(split.larger).toBeCloseTo(161.8, 1);
    expect(split.major).toBeCloseTo(61.8, 1);
    expect(split.minor).toBeCloseTo(38.2, 1);
    expect(split.major / split.minor).toBeCloseTo(goldenRatio);
    expect(split.sequence).toHaveLength(7);
  });
});
