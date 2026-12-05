import { describe, expect, it } from "vitest";

import { toSvgDataUri } from "../generators-shared/svg-data-uri";
import {
  createPlaceholderSvg,
  getAutoFontSize,
  parseSizeList,
  resolvePlaceholderText,
} from "./placeholder-design";

const design = {
  width: 300,
  height: 250,
  background: "#cccccc",
  textColor: "#333333",
  text: "",
  fontSize: 0,
};

describe("placeholder text", function () {
  it("defaults to the size and fills in placeholders", function () {
    expect(resolvePlaceholderText(design)).toBe("300×250");
    expect(resolvePlaceholderText({ ...design, text: "Ad {width} wide" })).toBe("Ad 300 wide");
  });

  it("sizes text to fit both edges", function () {
    expect(getAutoFontSize(300, 250, "300×250")).toBe(57);
    expect(getAutoFontSize(728, 90, "728×90")).toBe(36);
  });
});

describe("createPlaceholderSvg", function () {
  it("escapes text and builds a data URI that round-trips", function () {
    const svg = createPlaceholderSvg({ ...design, text: "<Hero & co>" });
    expect(svg).toContain("&lt;Hero &amp; co&gt;");
    expect(svg).toContain('width="300" height="250"');
    const uri = toSvgDataUri(svg);
    expect(uri.startsWith("data:image/svg+xml,")).toBe(true);
    expect(decodeURIComponent(uri.slice("data:image/svg+xml,".length)).replaceAll("'", '"')).toBe(
      svg,
    );
  });
});

describe("parseSizeList", function () {
  it("reads sizes in common notations and skips invalid ones", function () {
    expect(parseSizeList("300x250, 728×90\n1200 * 630\n0x10 99999x1 hello")).toEqual([
      { width: 300, height: 250 },
      { width: 728, height: 90 },
      { width: 1200, height: 630 },
    ]);
  });
});
