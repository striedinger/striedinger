import { describe, expect, it } from "vitest";

import {
  adjustLuminance,
  convertToAscii,
  createColoredHtml,
  getAsciiGrid,
  groupColorRuns,
  type AsciiOptions,
} from "./ascii-art";

const options: AsciiOptions = {
  brightness: 0,
  charset: "standard",
  columns: 2,
  contrast: 0,
  dither: false,
  invert: false,
};

function rgba(...pixels: number[][]) {
  return new Uint8ClampedArray(pixels.flat());
}

const black = [0, 0, 0, 255];
const white = [255, 255, 255, 255];

describe("getAsciiGrid", function () {
  it("halves the rows because characters are tall", function () {
    expect(getAsciiGrid(200, 100, 80, "standard")).toEqual({
      columns: 80,
      rows: 20,
      sampleHeight: 20,
      sampleWidth: 80,
    });
  });

  it("samples 2 × 4 pixels per braille character", function () {
    expect(getAsciiGrid(200, 100, 80, "braille")).toMatchObject({
      sampleHeight: 80,
      sampleWidth: 160,
    });
  });
});

describe("adjustLuminance", function () {
  it("leaves values alone by default and clamps adjustments", function () {
    expect(adjustLuminance(100, 0, 0)).toBeCloseTo(100);
    expect(adjustLuminance(250, 50, 0)).toBe(255);
    expect(adjustLuminance(200, 0, 50)).toBeGreaterThan(200);
    expect(adjustLuminance(60, 0, 50)).toBeLessThan(60);
  });
});

describe("convertToAscii", function () {
  it("uses dense characters for dark pixels and spaces for light ones", function () {
    expect(convertToAscii(rgba(black, white), 2, 1, options).text).toBe("@");
    expect(convertToAscii(rgba(white, black), 2, 1, options).text).toBe(" @");
  });

  it("swaps the ramp when inverted", function () {
    expect(convertToAscii(rgba(black, white), 2, 1, { ...options, invert: true }).text).toBe(" @");
  });

  it("treats transparent pixels as the white page", function () {
    expect(convertToAscii(rgba([0, 0, 0, 0]), 1, 1, options).text).toBe("");
  });

  it("uses shade blocks", function () {
    expect(convertToAscii(rgba(black), 1, 1, { ...options, charset: "blocks" }).text).toBe("█");
  });

  it("packs braille dots from a 2 × 4 block", function () {
    const leftColumn = rgba(black, white, black, white, black, white, black, white);
    const art = convertToAscii(leftColumn, 2, 4, { ...options, charset: "braille" });
    expect(art.text).toBe("⡇");
    expect(
      convertToAscii(
        rgba(
          ...Array.from({ length: 8 }, function fillBlack() {
            return black;
          }),
        ),
        2,
        4,
        {
          ...options,
          charset: "braille",
        },
      ).text,
    ).toBe("⣿");
  });

  it("keeps each cell's color", function () {
    const art = convertToAscii(rgba([255, 0, 0, 255]), 1, 1, options);
    expect(art.lines[0]?.[0]?.color).toBe("#ff0000");
  });
});

describe("colored HTML", function () {
  it("merges runs of one color", function () {
    expect(
      groupColorRuns([
        { character: "a", color: "#111111" },
        { character: "b", color: "#111111" },
        { character: "c", color: "#222222" },
      ]),
    ).toEqual([
      { color: "#111111", text: "ab" },
      { color: "#222222", text: "c" },
    ]);
  });

  it("escapes markup characters", function () {
    const html = createColoredHtml(
      { lines: [[{ character: "<", color: "#ffffff" }]], text: "<" },
      "#000000",
      "<script>",
    );
    expect(html).toContain("&lt;</span>");
    expect(html).not.toContain("<script>");
  });
});
