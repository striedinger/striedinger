import type { PreparedImage } from "./prepare-image";

import { layoutImagePage, pixelsToPoints, type ImagePageOptions } from "./image-page-layout";

/** Puts each image on its own page and returns the saved PDF. */
export async function buildImagesPdf(
  images: readonly PreparedImage[],
  options: ImagePageOptions,
): Promise<Uint8Array> {
  const { PDFDocument, clip, endPath, popGraphicsState, pushGraphicsState, rectangle } =
    await import("pdf-lib");
  const document = await PDFDocument.create();
  for (const image of images) {
    const embedded =
      image.format === "jpeg"
        ? // oxlint-disable-next-line no-await-in-loop -- Images embed one at a time to bound memory.
          await document.embedJpg(image.bytes)
        : // oxlint-disable-next-line no-await-in-loop -- Images embed one at a time to bound memory.
          await document.embedPng(image.bytes);
    const layout = layoutImagePage(
      pixelsToPoints(embedded.width),
      pixelsToPoints(embedded.height),
      options,
    );
    const page = document.addPage([layout.pageWidth, layout.pageHeight]);
    if (layout.clip) {
      page.pushOperators(
        pushGraphicsState(),
        rectangle(
          options.margin,
          options.margin,
          layout.pageWidth - options.margin * 2,
          layout.pageHeight - options.margin * 2,
        ),
        clip(),
        endPath(),
      );
    }
    page.drawImage(embedded, {
      height: layout.height,
      width: layout.width,
      x: layout.x,
      y: layout.y,
    });
    if (layout.clip) page.pushOperators(popGraphicsState());
  }
  return document.save();
}
