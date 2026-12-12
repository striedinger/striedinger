import type { PDFDocumentProxy } from "pdfjs-dist";

import type { ReadonlyValue } from "../../../../../../lib/values";

import { processBatch, range } from "../../../../../../lib/batch";
import {
  groupLines,
  groupParagraphs,
  type PositionedText,
  type TextBlock,
} from "./reconstruct-text";

export async function extractTextBlocks<DocumentType extends PDFDocumentProxy>(
  document: Readonly<DocumentType>,
  onPage: (pageNumber: number) => void,
  signal: Readonly<AbortSignal>,
): Promise<TextBlock[][]> {
  const pages: TextBlock[][] = [];
  for await (const pageNumber of processBatch(range(1, document.numPages + 1))) {
    signal.throwIfAborted();
    onPage(pageNumber);

    const page = await document.getPage(pageNumber);

    const content = await page.getTextContent();
    const items = content.items.flatMap(function toPositionedText<
      ItemType extends (typeof content.items)[number],
    >(item: ReadonlyValue<ItemType>): PositionedText[] {
      if (!("str" in item)) return [];
      const [, , skew = 0, scale = 0, x = 0, y = 0] = item.transform.filter(function isNumeric(
        value: unknown,
      ): value is number {
        return typeof value === "number";
      });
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
