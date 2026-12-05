/* oxlint-disable no-await-in-loop -- Pages are read in order, one at a time, to bound memory. */

import type { PDFDocumentProxy } from "pdfjs-dist";

import type { ViewerPageBox } from "./viewer-geometry";

import { buildPageText, type PageText, type TextRun } from "./search-text";

/** Every page's crop box and rotation, which size the scrolling column before pages draw. */
export async function readPageBoxes(document: PDFDocumentProxy, signal: AbortSignal) {
  const boxes: ViewerPageBox[] = [];
  for (let pageNumber = 1; pageNumber <= document.numPages; pageNumber += 1) {
    signal.throwIfAborted();
    const page = await document.getPage(pageNumber);
    const [left = 0, bottom = 0, right = 612, top = 792] = page.view;
    boxes.push({ rotate: page.rotate, view: [left, bottom, right, top] });
  }
  return boxes;
}

/** Every page's text layer, joined for searching. */
export async function readPageTexts(
  document: PDFDocumentProxy,
  onPage: (pageNumber: number) => void,
  signal: AbortSignal,
) {
  const pages: PageText[] = [];
  for (let pageNumber = 1; pageNumber <= document.numPages; pageNumber += 1) {
    signal.throwIfAborted();
    onPage(pageNumber);
    const page = await document.getPage(pageNumber);
    const content = await page.getTextContent();
    const runs = content.items.flatMap(function toRun(item): TextRun[] {
      if (!("str" in item)) return [];
      return [
        {
          hasEOL: item.hasEOL,
          str: item.str,
          transform: item.transform as number[],
          width: item.width,
        },
      ];
    });
    pages.push(buildPageText(runs));
    page.cleanup();
  }
  return pages;
}
