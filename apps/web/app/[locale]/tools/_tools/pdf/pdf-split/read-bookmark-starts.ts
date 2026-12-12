import type { PDFDocumentProxy } from "pdfjs-dist";

import type { ReadonlyValue } from "../../../../../../lib/values";

import { findDestinationPageIndex } from "../shared/pdf-destinations";

export async function readBookmarkStarts<DocumentType extends PDFDocumentProxy>(
  document: Readonly<DocumentType>,
) {
  const outline = (await document.getOutline()) as Awaited<
    ReturnType<PDFDocumentProxy["getOutline"]>
  > | null;
  const starts = await Promise.all(
    (outline ?? []).map(async function findStart<
      ItemType extends NonNullable<typeof outline>[number],
    >(item: ReadonlyValue<ItemType>) {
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
