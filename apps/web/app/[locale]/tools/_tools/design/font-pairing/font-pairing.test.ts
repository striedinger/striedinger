import { describe, expect, it } from "vitest";

import { formatPairingCss, getFontFamily, getFontNameFromFile, quoteFamily } from "./font-pairing";

const style = { size: 32, weight: 700, lineHeight: 1.2 };

describe("font pairing CSS", function () {
  it("quotes family names safely", function () {
    expect(quoteFamily('My "Font"')).toBe('"My \\"Font\\""');
  });

  it("uses stacks, local families, and loaded files", function () {
    expect(getFontFamily({ kind: "stack", id: "monospace" })).toContain("monospace");
    expect(getFontFamily({ kind: "local", family: "Georgia" })).toBe(
      '"Georgia", system-ui, sans-serif',
    );
  });

  it("adds @font-face rules for loaded files once", function () {
    const upload = {
      kind: "upload",
      family: "user-font-1",
      name: "Brand Sans",
      fileName: "BrandSans.woff2",
    } as const;
    const css = formatPairingCss(upload, style, upload, { size: 16, weight: 400, lineHeight: 1.6 });
    expect(css.match(/@font-face/g)).toHaveLength(1);
    expect(css).toContain('src: url("BrandSans.woff2") format("woff2");');
    expect(css).toContain("font-size: 2rem;");
    expect(css).toContain('font-family: "Brand Sans", system-ui, sans-serif;');
  });

  it("reads a font name from a file name", function () {
    expect(getFontNameFromFile("Brand-Sans_Bold.otf")).toBe("Brand Sans Bold");
  });
});
