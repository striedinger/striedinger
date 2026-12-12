import type { PdfPageInfo } from "./inspect-pdf";

import { matchPaperSize, type PaperSizeName } from "../shared/paper-sizes";

export interface PageSizeGroup {
  readonly height: number;
  readonly orientation: "landscape" | "portrait" | "square";
  readonly pages: number[];
  readonly paperName: PaperSizeName | undefined;
  readonly width: number;
}

export function getVisiblePageSize(page: PdfPageInfo) {
  const box = page.cropBox ?? page.mediaBox;
  const isTurned = page.rotation === 90 || page.rotation === 270;
  return isTurned
    ? { height: box.width, width: box.height }
    : { height: box.height, width: box.width };
}

export function getOrientation(width: number, height: number): PageSizeGroup["orientation"] {
  if (Math.abs(width - height) < 0.5) return "square";
  return width > height ? "landscape" : "portrait";
}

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
