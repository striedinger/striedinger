import { describe, expect, it } from "vitest";

import { getUnicodeBlock } from "./unicode-blocks";
import { countText, describeCodePoint, inspectText } from "./unicode-info";

describe("Unicode inspection", function () {
  it("describes a code point's category, script, block, and encodings", function () {
    expect(describeCodePoint("é")).toMatchObject({
      notation: "U+00E9",
      category: "Ll",
      script: "Latn",
      block: "Latin-1 Supplement",
      utf8: [0xc3, 0xa9],
      utf16: [0xe9],
      escapes: { html: "&#xE9;", javascript: "\\u00E9", css: "\\E9", url: "%C3%A9" },
      flags: [],
    });
    expect(describeCodePoint("😀")).toMatchObject({
      notation: "U+1F600",
      category: "So",
      block: "Emoticons",
      utf8: [0xf0, 0x9f, 0x98, 0x80],
      utf16: [0xd8_3d, 0xde_00],
      escapes: { javascript: "\\u{1F600}" },
      flags: ["emoji"],
    });
    expect(describeCodePoint("日")).toMatchObject({
      script: "Hani",
      block: "CJK Unified Ideographs",
    });
  });

  it("flags invisible, whitespace, bidi, and look-alike characters", function () {
    expect(describeCodePoint("​").flags).toEqual(["invisible"]);
    expect(describeCodePoint(" ")).toMatchObject({
      flags: ["whitespace", "invisible"],
      confusableWith: " ",
    });
    expect(describeCodePoint("‮").flags).toEqual(["invisible", "bidi"]);
    expect(describeCodePoint("а")).toMatchObject({ script: "Cyrl", confusableWith: "a" });
    expect(describeCodePoint("Ａ").confusableWith).toBe("A");
    expect(describeCodePoint("𝐀").confusableWith).toBe("A");
    expect(describeCodePoint("́").flags).toEqual(["combining"]);
    expect(describeCodePoint("￿").flags).toEqual(["noncharacter"]);
    expect(describeCodePoint("").flags).toEqual(["private-use"]);
  });

  it("groups code points into graphemes and counts text four ways", function () {
    const family = "👨‍👩‍👧";
    const { graphemes } = inspectText(`é${family}`, 100);
    expect(graphemes.map((grapheme) => grapheme.codePoints.length)).toEqual([2, 5]);
    expect(countText(`é${family}`)).toEqual({
      graphemes: 2,
      codePoints: 7,
      utf16Units: 10,
      utf8Bytes: 21,
    });
    expect(inspectText("abc", 2)).toMatchObject({
      truncated: true,
      graphemes: [{ text: "a" }, { text: "b" }],
    });
  });

  it("finds blocks across the code space", function () {
    expect(getUnicodeBlock(0x41)).toBe("Basic Latin");
    expect(getUnicodeBlock(0x1_d4_00)).toBe("Mathematical Alphanumeric Symbols");
    expect(getUnicodeBlock(0x10_ff_ff)).toBe("Supplementary Private Use Area-B");
    expect(getUnicodeBlock(0x2_fe_00)).toBeNull();
  });
});
