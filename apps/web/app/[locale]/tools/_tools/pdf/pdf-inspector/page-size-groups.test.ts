import { describe, expect, it } from "vitest";

import type { PdfPageInfo } from "./inspect-pdf";

import { groupPagesBySize } from "./page-size-groups";

function page(number: number, width: number, height: number, rotation = 0): PdfPageInfo {
  return {
    artBox: undefined,
    bleedBox: undefined,
    cropBox: undefined,
    mediaBox: { height, width, x: 0, y: 0 },
    number,
    rotation,
    trimBox: undefined,
  };
}

describe("groupPagesBySize", function () {
  it("groups pages by the size they show at, counting rotation", function () {
    const groups = groupPagesBySize([
      page(1, 595, 842),
      page(2, 842, 595),
      page(3, 595, 842, 90),
      page(4, 612, 792),
    ]);
    expect(groups).toEqual([
      expect.objectContaining({ orientation: "portrait", pages: [1], paperName: "A4" }),
      expect.objectContaining({ orientation: "landscape", pages: [2, 3], paperName: "A4" }),
      expect.objectContaining({ orientation: "portrait", pages: [4], paperName: "Letter" }),
    ]);
  });

  it("leaves custom sizes unnamed", function () {
    expect(groupPagesBySize([page(1, 500, 500)])).toEqual([
      expect.objectContaining({ orientation: "square", paperName: undefined }),
    ]);
  });
});
