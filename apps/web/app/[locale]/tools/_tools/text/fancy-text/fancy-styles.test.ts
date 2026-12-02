import { describe, expect, it } from "vitest";

import { applyFancyStyle, fancyStyleIds, toPlainText, type FancyStyleId } from "./fancy-styles";

const sample = "Hello World 2026";
const lossless: readonly FancyStyleId[] = [
  "bold",
  "italic",
  "boldItalic",
  "script",
  "boldScript",
  "fraktur",
  "boldFraktur",
  "doubleStruck",
  "monospace",
  "sans",
  "sansBold",
  "sansItalic",
  "sansBoldItalic",
  "circled",
  "fullwidth",
  "upsideDown",
  "strikethrough",
  "underline",
  "doubleUnderline",
  "overline",
  "slashed",
  "zalgo",
];

describe("fancy text", function () {
  it("uses the letterlike exceptions of the alphanumeric blocks", function () {
    expect(applyFancyStyle("Bh", "italic")).toBe("𝐵ℎ");
    expect(applyFancyStyle("Hello", "script")).toBe("ℋℯ𝓁𝓁ℴ");
    expect(applyFancyStyle("RZ", "doubleStruck")).toBe("ℝℤ");
    expect(applyFancyStyle("abc 1", "bold")).toBe("𝐚𝐛𝐜 𝟏");
  });

  it("styles circled, squared, small caps, and flipped text", function () {
    expect(applyFancyStyle("Ab0", "circled")).toBe("Ⓐⓑ⓪");
    expect(applyFancyStyle("ab", "negativeSquared")).toBe("🅰🅱");
    expect(applyFancyStyle("Small", "smallCaps")).toBe("ꜱᴍᴀʟʟ");
    expect(applyFancyStyle("hello!", "upsideDown")).toBe("¡ollǝɥ");
  });

  it("round-trips every lossless style back to plain text", function () {
    for (const style of lossless) {
      expect({ plain: toPlainText(applyFancyStyle(sample, style)), style }).toEqual({
        plain: sample,
        style,
      });
    }
  });

  it("recovers letters from case-folding styles", function () {
    expect(toPlainText(applyFancyStyle("abc", "negativeCircled"))).toBe("ABC");
    expect(toPlainText(applyFancyStyle("abc", "squared"))).toBe("ABC");
    expect(toPlainText(applyFancyStyle("small caps", "smallCaps"))).toBe("small caps");
    expect(toPlainText(applyFancyStyle("ab 12", "parenthesized"))).toBe("ab 12");
    expect(toPlainText(applyFancyStyle("x2", "superscript"))).toBe("x2");
  });

  it("keeps accented letters and covers every style", function () {
    expect(toPlainText("Crème brûlée")).toBe("Crème brûlée");
    expect(fancyStyleIds.length).toBeGreaterThanOrEqual(29);
  });
});
