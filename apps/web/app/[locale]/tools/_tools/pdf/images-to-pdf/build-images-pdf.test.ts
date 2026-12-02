import { PDFDocument } from "pdf-lib";
import { describe, expect, it } from "vitest";

import { buildImagesPdf } from "./build-images-pdf";

const twoByOnePng = Uint8Array.from(
  atob(
    "iVBORw0KGgoAAAANSUhEUgAAAAIAAAABCAYAAAD0In+KAAAAEUlEQVR42mP8z8DwnwEIGGEMAD8XA/1pDQ9fAAAAAElFTkSuQmCC",
  ),
  function toByte(character) {
    return character.codePointAt(0) ?? 0;
  },
);

describe("buildImagesPdf", function () {
  it("adds one page per image at the chosen paper size", async function () {
    const bytes = await buildImagesPdf(
      [
        { bytes: twoByOnePng, format: "png" },
        { bytes: twoByOnePng, format: "png" },
      ],
      { fit: "fit", margin: 0, orientation: "auto", pageSize: "A4" },
    );
    const document = await PDFDocument.load(bytes);
    expect(document.getPageCount()).toBe(2);
    expect(Math.round(document.getPage(0).getWidth())).toBe(842);
  });

  it("sizes pages to the image when asked", async function () {
    const bytes = await buildImagesPdf([{ bytes: twoByOnePng, format: "png" }], {
      fit: "fit",
      margin: 0,
      orientation: "auto",
      pageSize: "fit",
    });
    const page = (await PDFDocument.load(bytes)).getPage(0);
    expect([page.getWidth(), page.getHeight()]).toEqual([1.5, 0.75]);
  });
});
