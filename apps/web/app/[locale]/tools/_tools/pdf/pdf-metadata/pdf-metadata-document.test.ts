import { PDFDocument, PDFName } from "pdf-lib";
import { describe, expect, it } from "vitest";

import {
  fromDateTimeLocalValue,
  readPdfMetadata,
  toDateTimeLocalValue,
  writePdfMetadata,
} from "./pdf-metadata-document";

async function createPdf() {
  const document = await PDFDocument.create();
  document.addPage();
  document.setTitle("Quarterly report");
  document.setAuthor("Ada");
  document.setCreationDate(new Date("2024-01-02T03:04:00Z"));
  const xmp = document.context.stream("<x:xmpmeta>title</x:xmpmeta>", {
    Type: "Metadata",
    Subtype: "XML",
  });
  document.catalog.set(PDFName.of("Metadata"), document.context.register(xmp));
  return document.save();
}

describe("PDF metadata", function () {
  it("reads the Info fields and the XMP packet", async function () {
    const metadata = await readPdfMetadata(await createPdf());
    expect(metadata.info.title).toBe("Quarterly report");
    expect(metadata.info.author).toBe("Ada");
    expect(metadata.info.creationDate?.toISOString()).toBe("2024-01-02T03:04:00.000Z");
    expect(metadata.xmp).toContain("xmpmeta");
  });

  it("writes edited fields and drops emptied ones", async function () {
    const bytes = await createPdf();
    const metadata = await readPdfMetadata(bytes);
    const saved = await writePdfMetadata(bytes, {
      info: { ...metadata.info, author: "", subject: "Finance" },
      removeAll: false,
      removeDocumentId: false,
      removeXmp: false,
    });
    const reread = await readPdfMetadata(saved);
    expect(reread.info.subject).toBe("Finance");
    expect(reread.info.author).toBe("");
    expect(reread.info.title).toBe("Quarterly report");
    expect(reread.xmp).toContain("xmpmeta");
  });

  it("removes the Info dictionary, XMP, and document ID", async function () {
    const bytes = await createPdf();
    const metadata = await readPdfMetadata(bytes);
    const saved = await writePdfMetadata(bytes, {
      info: metadata.info,
      removeAll: true,
      removeDocumentId: true,
      removeXmp: false,
    });
    const text = new TextDecoder("latin1").decode(saved);
    expect(text).not.toContain("Quarterly report");
    expect(text).not.toContain("xmpmeta");
    const reread = await readPdfMetadata(saved);
    expect(reread.info.title).toBe("");
    expect(reread.hasDocumentId).toBe(false);
  });
});

describe("datetime-local values", function () {
  it("round-trips local dates", function () {
    const date = new Date(2025, 4, 6, 7, 8);
    expect(toDateTimeLocalValue(date)).toBe("2025-05-06T07:08");
    expect(fromDateTimeLocalValue("2025-05-06T07:08")?.getTime()).toBe(date.getTime());
    expect(fromDateTimeLocalValue("")).toBeUndefined();
  });
});
