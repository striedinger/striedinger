import { describe, expect, it } from "vitest";

import type { WaveformImageOptions } from "./waveform-image";

import { createWaveformSvg, layoutWaveform } from "./waveform-image";

const options: WaveformImageOptions = {
  background: null,
  barGap: 2,
  barWidth: 4,
  color: "#007aff",
  height: 100,
  style: "bars",
  width: 118,
};

function countMatches(text: string, pattern: RegExp) {
  return text.match(pattern)?.length ?? 0;
}

describe("layoutWaveform", function () {
  it("fits bars across the width, the loudest filling the height", function () {
    const { bars } = layoutWaveform(Float32Array.from([0.25, 0.5, 0.125, 0.5]), options);
    expect(bars).toHaveLength(20);
    expect(
      Math.max(
        ...bars.map(function barHeight(bar) {
          return bar.height;
        }),
      ),
    ).toBe(100);
    expect(bars[0]).toMatchObject({ height: 50, x: 0, y: 25 });
  });

  it("closes the mirror outline and leaves the line open", function () {
    const levels = Float32Array.from([0.2, 1, 0.4]);
    expect(layoutWaveform(levels, { ...options, style: "mirror" }).path).toMatch(/^M.*Z$/);
    expect(layoutWaveform(levels, { ...options, style: "line" }).path).not.toContain("Z");
  });
});

describe("createWaveformSvg", function () {
  it("adds a background only when one is chosen", function () {
    const levels = Float32Array.from([0.5, 1]);
    const transparent = createWaveformSvg(levels, options);
    const filled = createWaveformSvg(levels, { ...options, background: "#ffffff" });
    expect(countMatches(transparent, /<rect /g)).toBe(20);
    expect(countMatches(filled, /<rect /g)).toBe(21);
    expect(filled).toContain('fill="#ffffff"');
  });

  it("escapes colors", function () {
    expect(
      createWaveformSvg(Float32Array.from([1]), { ...options, color: '"><script>' }),
    ).not.toContain("<script>");
  });
});
