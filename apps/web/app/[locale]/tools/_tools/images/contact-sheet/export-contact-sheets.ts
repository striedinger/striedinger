import type { ReadonlyValue } from "../../../../../../lib/values";
import type { DrawingCanvas } from "../batch-shared/drawing-canvas";

import { localBytes } from "../../../../../../lib/array-buffers";
import { canvasToBlob } from "../../../../../../lib/tools/images";

export type SheetFormat = "png" | "jpeg" | "pdf";

export async function exportContactSheets<Sheet extends DrawingCanvas>(
  sheets: readonly ReadonlyValue<Sheet>[],
  format: SheetFormat,
  quality: number,
): Promise<{ readonly data: Blob; readonly name: string }[]> {
  if (format !== "pdf") {
    const type = format === "png" ? "image/png" : "image/jpeg";
    const extension = format === "png" ? "png" : "jpg";
    return Promise.all(
      sheets.map(async function encodeSheet<SheetType extends DrawingCanvas>(
        sheet: ReadonlyValue<SheetType>,
        index: number,
      ) {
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
    sheets.map(async function encodeSheet<SheetType extends DrawingCanvas>(
      sheet: ReadonlyValue<SheetType>,
    ) {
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
      data: new Blob([localBytes(bytes)], { type: "application/pdf" }),
      name: "contact-sheet.pdf",
    },
  ];
}
