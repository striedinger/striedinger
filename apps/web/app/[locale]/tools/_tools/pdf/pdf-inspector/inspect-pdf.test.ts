import { PageSizes, PDFDocument, PDFName, StandardFonts } from "pdf-lib";
import { describe, expect, it } from "vitest";

import { inspectPdf } from "./inspect-pdf";

const onePixelPng = Uint8Array.from(
  atob(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  ),
  function toByte(character) {
    return character.codePointAt(0) ?? 0;
  },
);

async function createPdf() {
  const document = await PDFDocument.create();
  document.setProducer("Test Producer");
  const font = await document.embedFont(StandardFonts.Helvetica);
  const image = await document.embedPng(onePixelPng);
  const first = document.addPage(PageSizes.A4);
  first.drawText("Hello", { font, x: 50, y: 700 });
  first.drawImage(image, { x: 50, y: 50, width: 10, height: 10 });
  const second = document.addPage([792, 612]);
  second.drawText("Again", { font, x: 50, y: 500 });
  second.setTrimBox(10, 10, 762, 582);
  const link = document.context.obj({
    Type: "Annot",
    Subtype: "Link",
    Rect: [0, 0, 10, 10],
  });
  second.node.set(PDFName.of("Annots"), document.context.obj([document.context.register(link)]));
  await document.attach(new TextEncoder().encode("notes"), "notes.txt", {
    description: "Reviewer notes",
    mimeType: "text/plain",
  });
  return document.save({ useObjectStreams: false });
}

describe("inspectPdf", function () {
  it("reports document facts, pages, fonts, images, and attachments", async function () {
    const bytes = await createPdf();
    const inspection = await inspectPdf(bytes, bytes);

    expect(inspection.document.pageCount).toBe(2);
    expect(inspection.document.producer).toBe("Test Producer");
    expect(inspection.document.encryption).toBeUndefined();
    expect(inspection.document.version).toBe("1.7");

    expect(inspection.pages[0]?.mediaBox).toMatchObject({ width: 595.28, height: 841.89 });
    expect(inspection.pages[1]?.trimBox).toMatchObject({ width: 762, height: 582 });

    expect(inspection.fonts).toHaveLength(1);
    expect(inspection.fonts[0]).toMatchObject({
      embedded: false,
      name: "Helvetica",
      pages: [1, 2],
      type: "Type1",
    });

    expect(inspection.images).toHaveLength(1);
    expect(inspection.images[0]).toMatchObject({ width: 1, height: 1, filters: ["FlateDecode"] });

    expect(inspection.annotations).toEqual([{ count: 1, name: "Link" }]);
    expect(inspection.attachments).toEqual([
      {
        description: "Reviewer notes",
        id: "attachment-0",
        mimeType: "text/plain",
        name: "notes.txt",
        size: 5,
      },
    ]);
    expect(inspection.size.images).toBeGreaterThan(0);
    expect(inspection.size.content).toBeGreaterThan(0);
  });
});
