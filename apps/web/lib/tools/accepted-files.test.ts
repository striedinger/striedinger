import { describe, expect, it } from "vitest";

import { filterAcceptedFiles } from "./accepted-files";

function createFile(name: string, type: string) {
  return new File(["x"], name, { type });
}

describe("filterAcceptedFiles", function () {
  it("keeps files matching a wildcard MIME type, an exact type, or an extension", function () {
    const png = createFile("photo.png", "image/png");
    const pdf = createFile("Report.PDF", "application/pdf");
    const zip = createFile("archive.zip", "application/zip");

    expect(filterAcceptedFiles([png, pdf, zip], "image/*")).toEqual([png]);
    expect(filterAcceptedFiles([png, pdf, zip], ".pdf,application/zip")).toEqual([pdf, zip]);
    expect(filterAcceptedFiles([png, pdf, zip], "*/*")).toEqual([png, pdf, zip]);
  });

  it("keeps files without a reported type for the tool to judge", function () {
    const heic = createFile("photo.heic", "");

    expect(filterAcceptedFiles([heic], "image/*")).toEqual([heic]);
  });
});
