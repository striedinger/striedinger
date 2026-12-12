import type { PDFDocumentProxy } from "pdfjs-dist";

import { findDestinationPageIndex } from "../shared/pdf-destinations";

export interface OutlineEntry {
  children: OutlineEntry[];
  id: string;
  pageNumber: number | undefined;
  title: string;
}

type OutlineItem = Awaited<ReturnType<PDFDocumentProxy["getOutline"]>>[number];

async function resolveEntries(
  document: PDFDocumentProxy,
  items: readonly OutlineItem[],
  parentId: string,
): Promise<OutlineEntry[]> {
  return Promise.all(
    items.map(async function resolveEntry(item, index) {
      const id = `${parentId}.${index}`;
      let pageIndex: number | undefined;
      try {
        pageIndex = await findDestinationPageIndex(document, item.dest);
      } catch {
        pageIndex = undefined;
      }
      return {
        children: await resolveEntries(document, item.items, id),
        id,
        pageNumber: pageIndex === undefined ? undefined : pageIndex + 1,
        title: item.title,
      };
    }),
  );
}

export async function readOutline(document: PDFDocumentProxy) {
  const outline = (await document.getOutline()) as OutlineItem[] | null;
  return resolveEntries(document, outline ?? [], "outline");
}
