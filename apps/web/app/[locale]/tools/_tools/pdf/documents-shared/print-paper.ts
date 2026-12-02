import { paperSizes } from "../shared/paper-sizes";

export const printPapers = ["A4", "Letter", "Legal", "A5"] as const;

export type PrintPaper = (typeof printPapers)[number];

/** A paper size in points, turned for landscape. */
export function getPaperPoints(paper: PrintPaper, landscape: boolean) {
  const size = paperSizes.find(function matchesName(candidate) {
    return candidate.name === paper;
  }) ?? { height: 842, width: 595 };
  return landscape
    ? { height: size.width, width: size.height }
    : { height: size.height, width: size.width };
}

/** The CSS `@page` size for a paper, such as `210mm 297mm`. */
export function getPageSizeCss(paper: PrintPaper, landscape: boolean) {
  const { height, width } = getPaperPoints(paper, landscape);
  return `${(width / 72).toFixed(3)}in ${(height / 72).toFixed(3)}in`;
}
