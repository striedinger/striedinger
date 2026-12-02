import { pdfSourceMessageKeys } from "../documents-shared/pdf-source-messages";

export const pdfCompareMessageKeys = [
  ...pdfSourceMessageKeys,
  "Options",
  "Original",
  "Revised",
  "Page Offset",
  "Use an offset when one document has extra pages at the start. With 1, page 1 of the original is compared with page 2 of the revised version.",
  "Changes by Page",
  "Comparing pages…",
  "Pages {first} and {second}",
  "Only in the original",
  "Only in the revised version",
  "No visible changes",
  "{percent} changed",
  "View",
  "Side by Side",
  "Overlay",
  "Blink",
  "Difference",
  "Zoom",
  "Switch",
  "Red marks content only in the original, blue marks content only in the revised version.",
  "Changed pixels are marked in red over the original.",
  "Text Changes",
  "No text changes on this page.",
  "Page {number}",
] as const;

export type PdfCompareMessageKey = (typeof pdfCompareMessageKeys)[number];
