import type { PDFDocument } from "pdf-lib";

/**
 * Swaps a page for a picture of it, the size the page displays at, which drops its text,
 * vector content, and annotations for good.
 */
export async function replacePageWithImage(
  document: PDFDocument,
  pageIndex: number,
  image: { bytes: Uint8Array; type: "image/png" | "image/jpeg" },
  size: { height: number; width: number },
) {
  const embedded =
    image.type === "image/png"
      ? await document.embedPng(image.bytes)
      : await document.embedJpg(image.bytes);
  const page = document.insertPage(pageIndex, [size.width, size.height]);
  page.drawImage(embedded, { height: size.height, width: size.width, x: 0, y: 0 });
  document.removePage(pageIndex + 1);
}
