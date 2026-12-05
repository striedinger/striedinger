import { describe, expect, it } from "vitest";

import { contrastRatio, parseColor, type Rgba } from "../shared/color";
import { formatRatio, getApcaLevel, measureContrast, suggestPassingColor } from "./contrast";

function parse(input: string): Rgba {
  const color = parseColor(input);
  if (!color) throw new Error(`Could not parse ${input}`);
  return color;
}

function requireColor(color: Rgba | undefined): Rgba {
  if (!color) throw new Error("Expected a color");
  return color;
}

describe("measureContrast", function () {
  it("checks every WCAG criterion", function () {
    const result = measureContrast(parse("#767676"), parse("#ffffff"));
    expect(formatRatio(result.ratio)).toBe("4.54:1");
    expect(
      result.criteria.map(function describeCriterion(criterion) {
        return [criterion.id, criterion.passes];
      }),
    ).toEqual([
      ["normal-aa", true],
      ["normal-aaa", false],
      ["large-aa", true],
      ["large-aaa", true],
      ["ui-aa", true],
    ]);
  });

  it("never rounds a failing ratio up to a passing one", function () {
    expect(formatRatio(4.499_9)).toBe("4.49:1");
  });
});

describe("getApcaLevel", function () {
  it("grades the magnitude regardless of polarity", function () {
    expect(getApcaLevel(106)).toBe("body-preferred");
    expect(getApcaLevel(-80)).toBe("body");
    expect(getApcaLevel(62)).toBe("large");
    expect(getApcaLevel(10)).toBe("fail");
  });
});

describe("suggestPassingColor", function () {
  it("returns the color unchanged when it already passes", function () {
    const text = parse("#000");
    expect(suggestPassingColor(text, parse("#fff"), "text", 7)).toBe(text);
  });

  it("darkens text just enough on a light background", function () {
    const background = parse("#ffffff");
    const suggestion = requireColor(suggestPassingColor(parse("#999999"), background, "text", 4.5));
    const ratio = contrastRatio(suggestion, background);
    expect(ratio).toBeGreaterThanOrEqual(4.5);
    expect(ratio).toBeLessThan(4.6);
  });

  it("can lighten the background instead", function () {
    const text = parse("#1e40af");
    const suggestion = requireColor(suggestPassingColor(text, parse("#3b82f6"), "background", 4.5));
    expect(contrastRatio(text, suggestion)).toBeGreaterThanOrEqual(4.5);
  });

  it("gives up when no lightness reaches the target", function () {
    expect(suggestPassingColor(parse("#777"), parse("#777"), "background", 21)).toBeUndefined();
  });
});
