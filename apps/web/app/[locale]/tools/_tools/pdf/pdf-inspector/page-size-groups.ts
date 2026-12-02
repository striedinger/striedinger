import type { PdfPageInfo } from "./inspect-pdf";

import { matchPaperSize, type PaperSizeName } from "../shared/paper-sizes";

export interface PageSizeGroup {
  height: number;
  orientation: "landscape" | "portrait" | "square";
  pages: number[];
  paperName: PaperSizeName | undefined;
  width: number;
}

/** The size a page shows at: its crop box, turned by its rotation. */
export function getVisiblePageSize(page: PdfPageInfo) {
  const box = page.cropBox ?? page.mediaBox;
  const isTurned = page.rotation === 90 || page.rotation === 270;
  return isTurned
    ? { height: box.width, width: box.height }
    : { height: box.height, width: box.width };
}

/** Whether a page is wider than tall, within half a point. */
export function getOrientation(width: number, height: number): PageSizeGroup["orientation"] {
  if (Math.abs(width - height) < 0.5) return "square";
  return width > height ? "landscape" : "portrait";
}

/** Groups pages that show at the same size, in order of first appearance. */
export function groupPagesBySize(pages: readonly PdfPageInfo[]): PageSizeGroup[] {
  const groups = new Map<string, PageSizeGroup>();
  for (const page of pages) {
    const { height, width } = getVisiblePageSize(page);
    const key = `${Math.round(width)}x${Math.round(height)}`;
    const group = groups.get(key);
    if (group) {
      group.pages.push(page.number);
      continue;
    }
    groups.set(key, {
      height,
      orientation: getOrientation(width, height),
      pages: [page.number],
      paperName: matchPaperSize(width, height)?.name,
      width,
    });
  }
  return [...groups.values()];
}
