import { pageRangeMessageKeys } from "../shared/page-range-messages";
import { pdfOpenMessageKeys } from "../shared/pdf-open-messages";

export const pdfSplitMessageKeys = [
  ...pdfOpenMessageKeys,
  ...pageRangeMessageKeys,
  "Split method",
  "Page ranges",
  "Every page",
  "Every N pages",
  "By file size",
  "At bookmarks",
  "Ranges",
  "Each range becomes its own PDF.",
  "Pages per file",
  "Maximum size",
  "Sizes are estimates. Each file keeps the fonts and images its pages need.",
  "Measuring pages…",
  "This PDF has no bookmarks.",
  "Parts",
  "Part {number}",
  "Pages {range}",
  "Save",
  "Download ZIP",
  "Save PDF",
  "Processing…",
  "Something went wrong. Try again.",
] as const;

export type PdfSplitMessageKey = (typeof pdfSplitMessageKeys)[number];
