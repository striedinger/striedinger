import type { PDFDocumentProxy } from "pdfjs-dist";

import { findDestinationPageIndex } from "../shared/pdf-destinations";

/** The first page of each top-level bookmark, with its title, in outline order. */
export async function readBookmarkStarts(document: PDFDocumentProxy) {
  const outline = (await document.getOutline()) as Awaited<
    ReturnType<PDFDocumentProxy["getOutline"]>
  > | null;
  const starts = await Promise.all(
    (outline ?? []).map(async function findStart(item) {
      try {
        const pageIndex = await findDestinationPageIndex(document, item.dest);
        return pageIndex === undefined ? [] : [{ pageNumber: pageIndex + 1, title: item.title }];
      } catch {
        return [];
      }
    }),
  );
  return starts.flat();
}
