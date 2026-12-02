import { describe, expect, it } from "vitest";

import { asciiTable } from "./ascii-table";
import { httpStatuses } from "./http-statuses";
import { searchMimeTypes } from "./mime-types";

describe("MIME lookup", function () {
  it("finds a type from an extension or file name", function () {
    expect(searchMimeTypes(".JPG")[0]).toEqual(["jpg", "image/jpeg"]);
    expect(searchMimeTypes("report.final.pdf")[0]).toEqual(["pdf", "application/pdf"]);
  });

  it("finds every extension of a type", function () {
    const extensions = searchMimeTypes("image/jpeg").map(function readExtension([extension]) {
      return extension;
    });
    expect(extensions.slice(0, 2).toSorted()).toEqual(["jpeg", "jpg"]);
  });
});

describe("ASCII table", function () {
  it("describes printable characters and control codes", function () {
    expect(asciiTable[65]).toMatchObject({
      character: "A",
      hex: "41",
      octal: "101",
      html: "&#65;",
    });
    expect(asciiTable[60]?.html).toBe("&lt;");
    expect(asciiTable[10]).toMatchObject({ character: "LF", name: "Line Feed", isControl: true });
    expect(asciiTable[127]?.name).toBe("Delete");
    expect(asciiTable).toHaveLength(128);
  });
});

describe("HTTP statuses", function () {
  it("lists each code once, in order", function () {
    const codes = httpStatuses.map(function readCode(status) {
      return status.code;
    });
    expect(codes).toEqual(
      codes.toSorted(function compareCodes(first, second) {
        return first - second;
      }),
    );
    expect(new Set(codes).size).toBe(codes.length);
  });
});
