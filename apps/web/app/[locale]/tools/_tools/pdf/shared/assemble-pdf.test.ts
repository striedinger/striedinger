import { degrees, PDFDocument } from "pdf-lib";
import { describe, expect, it } from "vitest";

import { assemblePdf } from "./assemble-pdf";

async function createPdf(widths: number[], title?: string) {
  const document = await PDFDocument.create();
  if (title) document.setTitle(title);
  for (const width of widths) document.addPage([width, 500]);
  document.getPages()[0]?.setRotation(degrees(90));
  return document.save();
}

describe("assemblePdf", function () {
  it("orders, repeats, turns, and adds blank pages across sources", async function () {
    const sources = new Map([
      ["a", await createPdf([100, 200, 300], "Report")],
      ["b", await createPdf([400])],
    ]);
    const bytes = await assemblePdf(
      sources,
      [
        { kind: "pdf", documentId: "a", pageNumber: 3 },
        { kind: "pdf", documentId: "b", pageNumber: 1 },
        { kind: "blank", width: 50, height: 60 },
        { kind: "pdf", documentId: "a", pageNumber: 1, rotation: 90 },
        { kind: "pdf", documentId: "a", pageNumber: 3, rotation: -90 },
      ],
      { metadataFrom: "a" },
    );
    const result = await PDFDocument.load(bytes);
    expect(
      result.getPages().map(function describePage(page) {
        return [page.getWidth(), page.getRotation().angle];
      }),
    ).toEqual([
      [300, 0],
      [400, 90],
      [50, 0],
      [100, 180],
      [300, 270],
    ]);
    expect(result.getTitle()).toBe("Report");
  });
});
