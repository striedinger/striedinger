import type { PDFDocumentProxy } from "pdfjs-dist";

import type { ViewRect } from "./redaction-geometry";

import { findTextMatches, getTextRunRect } from "./redaction-geometry";

/** An area to black out: a search match (one rectangle per line it spans) or a drawn box. */
export interface Redaction {
  id: string;
  include: boolean;
  pageIndex: number;
  rects: ViewRect[];
  /** The matched text, or empty for a drawn box. */
  text: string;
}

/** Searches every page's text layer and returns a redaction for each match. */
export async function findRedactions(
  document: PDFDocumentProxy,
  pattern: RegExp,
  idPrefix: string,
): Promise<Redaction[]> {
  const redactions: Redaction[] = [];
  for (let pageIndex = 0; pageIndex < document.numPages; pageIndex += 1) {
    // oxlint-disable-next-line no-await-in-loop -- Pages are searched one at a time.
    const page = await document.getPage(pageIndex + 1);
    try {
      const viewport = page.getViewport({ scale: 1 });
      // oxlint-disable-next-line no-await-in-loop -- Pages are searched one at a time.
      const content = await page.getTextContent();
      const items = content.items.flatMap(function keepText(item) {
        return "str" in item ? [item] : [];
      });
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
