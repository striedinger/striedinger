import type { PDFDocumentProxy } from "pdfjs-dist";

import {
  groupLines,
  groupParagraphs,
  type PositionedText,
  type TextBlock,
} from "./reconstruct-text";

/** Reads every page's text layer with pdf.js and rebuilds its lines and paragraphs. */
export async function extractTextBlocks(
  document: PDFDocumentProxy,
  onPage: (pageNumber: number) => void,
  signal: AbortSignal,
): Promise<TextBlock[][]> {
  const pages: TextBlock[][] = [];
  for (let pageNumber = 1; pageNumber <= document.numPages; pageNumber += 1) {
    signal.throwIfAborted();
    onPage(pageNumber);
    // oxlint-disable-next-line no-await-in-loop -- Pages are read in order, one at a time.
    const page = await document.getPage(pageNumber);
    // oxlint-disable-next-line no-await-in-loop -- Pages are read in order, one at a time.
    const content = await page.getTextContent();
    const items = content.items.flatMap(function toPositionedText(item): PositionedText[] {
      if (!("str" in item)) return [];
      const [, , skew = 0, scale = 0, x = 0, y = 0] = item.transform as number[];
      return [
        {
          fontSize: Math.hypot(skew, scale) || item.height,
          text: item.str,
          width: item.width,
          x,
          y,
        },
      ];
    });
    pages.push(groupParagraphs(groupLines(items)));
    page.cleanup();
  }
  return pages;
}
