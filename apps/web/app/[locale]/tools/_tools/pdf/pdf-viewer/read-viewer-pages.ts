import type { PDFDocumentProxy } from "pdfjs-dist";

import type { ReadonlyValue } from "../../../../../../lib/values";
import type { ViewerPageBox } from "./viewer-geometry";

import { processBatch, range } from "../../../../../../lib/batch";
import { buildPageText, type PageText, type TextRun } from "./search-text";

export async function readPageBoxes<DocumentType extends PDFDocumentProxy>(
  document: Readonly<DocumentType>,
  signal: Readonly<AbortSignal>,
) {
  const boxes: ViewerPageBox[] = [];
  for await (const pageNumber of processBatch(range(1, document.numPages + 1))) {
    signal.throwIfAborted();
    const page = await document.getPage(pageNumber);
    const [left = 0, bottom = 0, right = 612, top = 792] = page.view;
    boxes.push({ rotate: page.rotate, view: [left, bottom, right, top] });
  }
  return boxes;
}

export async function readPageTexts<DocumentType extends PDFDocumentProxy>(
  document: Readonly<DocumentType>,
  onPage: (pageNumber: number) => void,
  signal: Readonly<AbortSignal>,
) {
  const pages: PageText[] = [];
  for await (const pageNumber of processBatch(range(1, document.numPages + 1))) {
    signal.throwIfAborted();
    onPage(pageNumber);
    const page = await document.getPage(pageNumber);
    const content = await page.getTextContent();
    const runs = content.items.flatMap(function toRun<
      ItemType extends (typeof content.items)[number],
    >(item: ReadonlyValue<ItemType>): TextRun[] {
      if (!("str" in item)) return [];
      return [
        {
          hasEOL: item.hasEOL,
          str: item.str,
          transform: item.transform.filter(function isNumeric(value: unknown): value is number {
            return typeof value === "number";
          }),
          width: item.width,
        },
      ];
    });
    pages.push(buildPageText(runs));
    page.cleanup();
  }
  return pages;
}
