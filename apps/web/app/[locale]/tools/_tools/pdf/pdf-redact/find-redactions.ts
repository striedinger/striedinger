import type { PDFDocumentProxy } from "pdfjs-dist";

import type { PositionedText, ViewRect } from "./redaction-geometry";

import { processBatch, range } from "../../../../../../lib/batch";
import { findTextMatches, getTextRunRect } from "./redaction-geometry";

export interface Redaction {
  readonly id: string;
  readonly include: boolean;
  readonly pageIndex: number;
  readonly rects: readonly ViewRect[];
  readonly text: string;
}

export async function findRedactions<DocumentType extends PDFDocumentProxy>(
  document: Readonly<DocumentType>,
  pattern: Readonly<RegExp>,
  idPrefix: string,
): Promise<Redaction[]> {
  const redactions: Redaction[] = [];
  for await (const pageIndex of processBatch(range(0, document.numPages))) {
    const page = await document.getPage(pageIndex + 1);
    try {
      const viewport = page.getViewport({ scale: 1 });

      const content = await page.getTextContent();
      const items: PositionedText[] = [];
      for (const item of content.items) if ("str" in item) items.push(item);
      for (const [matchIndex, match] of findTextMatches(items, pattern).entries()) {
        const rects = match.segments.flatMap(function locateSegment(segment) {
          const item = items[segment.item];
          return item ? [getTextRunRect(item, segment.start, segment.end, viewport.transform)] : [];
        });
        if (rects.length === 0) continue;
        redactions.push({
          id: `${idPrefix}-${pageIndex}-${matchIndex}`,
          include: true,
          pageIndex,
          rects,
          text: match.text,
        });
      }
    } finally {
      page.cleanup();
    }
  }
  return redactions;
}
