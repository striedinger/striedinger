import type { DrawingCanvas } from "../batch-shared/drawing-canvas";

import { canvasToBlob } from "../../../../../../lib/tools/images";

export type SheetFormat = "png" | "jpeg" | "pdf";

/** Encodes rendered sheets as images, or as one PDF with a page per sheet at 96 dpi. */
export async function exportContactSheets(
  sheets: readonly DrawingCanvas[],
  format: SheetFormat,
  quality: number,
): Promise<{ data: Blob; name: string }[]> {
  if (format !== "pdf") {
    const type = format === "png" ? "image/png" : "image/jpeg";
    const extension = format === "png" ? "png" : "jpg";
    return Promise.all(
      sheets.map(async function encodeSheet(sheet, index) {
        return {
          data: await canvasToBlob(sheet, type, quality / 100),
          name:
            sheets.length > 1
              ? `contact-sheet-${index + 1}.${extension}`
              : `contact-sheet.${extension}`,
        };
      }),
    );
  }
  const { PDFDocument } = await import("pdf-lib");
  const document = await PDFDocument.create();
  const jpegs = await Promise.all(
    sheets.map(async function encodeSheet(sheet) {
      return (await canvasToBlob(sheet, "image/jpeg", quality / 100)).arrayBuffer();
    }),
  );
  const embedded = await Promise.all(
    jpegs.map(function embedSheet(jpeg) {
      return document.embedJpg(jpeg);
    }),
  );
  for (const [index, sheet] of sheets.entries()) {
    const image = embedded[index];
    if (!image) continue;
    const width = sheet.width * 0.75;
    const height = sheet.height * 0.75;
    document.addPage([width, height]).drawImage(image, { x: 0, y: 0, width, height });
  }
  const bytes = await document.save();
  return [
    {
      data: new Blob([bytes as Uint8Array<ArrayBuffer>], { type: "application/pdf" }),
      name: "contact-sheet.pdf",
    },
  ];
}
