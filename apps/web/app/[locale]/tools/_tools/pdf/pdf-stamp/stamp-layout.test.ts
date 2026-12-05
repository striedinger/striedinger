import { describe, expect, it } from "vitest";

import type { StampSettings } from "./stamp-layout";

import {
  fillTokens,
  formatBatesNumber,
  formatPageNumber,
  getEdgeAnchor,
  layoutStamps,
  toRoman,
} from "./stamp-layout";

const page = { height: 800, width: 600 };

const settings: StampSettings = {
  bates: { digits: 6, position: "bottom-right", prefix: "ACME", start: 41, suffix: "-C" },
  date: { position: "top-right", text: "June 1, 2026" },
  fontSize: 10,
  headerFooter: {
    "bottom-center": "{page} / {pages}",
    "bottom-left": "",
    "bottom-right": "",
    "top-center": "",
    "top-left": "{filename} — {title}",
    "top-right": "{date}",
  },
  margin: 36,
  mode: "numbers",
  numbers: { format: "page-of-total", position: "bottom-center", skipFirst: false, start: 1 },
  watermark: {
    imageAspect: undefined,
    imageScale: 0.5,
    kind: "text",
    opacity: 0.2,
    position: "center",
    rotation: 45,
    text: "DRAFT",
    tiled: false,
  },
};

const context = {
  date: "2026-06-01",
  fileName: "report.pdf",
  pageOfTotalTemplate: "Page {page} of {pages}",
  title: "Annual Report",
};

function textOf(stamps: ReturnType<typeof layoutStamps>) {
  return stamps.map(function readText(stamp) {
    return stamp.kind === "text" ? stamp.text : "image";
  });
}

describe("page number formats", function () {
  it("writes Roman numerals", function () {
    expect(toRoman(1994)).toBe("mcmxciv");
    expect(toRoman(4)).toBe("iv");
    expect(formatPageNumber("roman-upper", 9, 10, "")).toBe("IX");
  });

  it("formats plain, dashed, and translated page-of-total numbers", function () {
    expect(formatPageNumber("plain", 3, 9, "")).toBe("3");
    expect(formatPageNumber("dashes", 3, 9, "")).toBe("- 3 -");
    expect(formatPageNumber("page-of-total", 3, 9, "Seite {page} von {pages}")).toBe(
      "Seite 3 von 9",
    );
  });
});

describe("formatBatesNumber", function () {
  it("pads the number and wraps it in the prefix and suffix", function () {
    expect(formatBatesNumber("ACME", 42, 6, "")).toBe("ACME000042");
    expect(formatBatesNumber("", 1234567, 4, "-X")).toBe("1234567-X");
  });
});

describe("fillTokens", function () {
  it("replaces known tokens and keeps unknown ones", function () {
    expect(fillTokens("{page} of {pages} {unknown}", { page: "2", pages: "5" })).toBe(
      "2 of 5 {unknown}",
    );
  });
});

describe("getEdgeAnchor", function () {
  it("aligns text toward the nearest edge inside the margin", function () {
    expect(getEdgeAnchor("top-left", page, 36, 10)).toEqual({ align: "start", x: 36, y: 756 });
    expect(getEdgeAnchor("bottom-right", page, 36, 10)).toEqual({ align: "end", x: 564, y: 38 });
    expect(getEdgeAnchor("bottom-center", page, 36, 10).align).toBe("middle");
  });
});

describe("layoutStamps", function () {
  it("numbers stamped pages from the start number and skips the cover", function () {
    const skipping = {
      ...settings,
      numbers: { ...settings.numbers, skipFirst: true, start: 1 },
    };
    const counts = { pageCount: 4, stampedCount: 4 };
    expect(layoutStamps(skipping, { index: 0, ordinal: 0, size: page }, counts, context)).toEqual(
      [],
    );
    expect(
      textOf(layoutStamps(skipping, { index: 1, ordinal: 1, size: page }, counts, context)),
    ).toEqual(["Page 1 of 3"]);
  });

  it("fills header and footer slots with tokens and leaves empty slots out", function () {
    const stamps = layoutStamps(
      { ...settings, mode: "header-footer" },
      { index: 2, ordinal: 2, size: page },
      { pageCount: 7, stampedCount: 7 },
      context,
    );
    expect(textOf(stamps)).toEqual(["report.pdf — Annual Report", "2026-06-01", "3 / 7"]);
  });

  it("counts Bates numbers across the stamped pages", function () {
    const stamps = layoutStamps(
      { ...settings, mode: "bates" },
      { index: 5, ordinal: 2, size: page },
      { pageCount: 9, stampedCount: 4 },
      context,
    );
    expect(textOf(stamps)).toEqual(["ACME000043-C"]);
  });

  it("tiles a watermark across the page", function () {
    const stamps = layoutStamps(
      { ...settings, mode: "watermark", watermark: { ...settings.watermark, tiled: true } },
      { index: 0, ordinal: 0, size: page },
      { pageCount: 1, stampedCount: 1 },
      context,
    );
    expect(stamps.length).toBeGreaterThan(4);
  });
});
