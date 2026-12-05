import { pdfOpenMessageKeys } from "../shared/pdf-open-messages";

export const pdfToTextMessageKeys = [
  ...pdfOpenMessageKeys,
  "Reading page {current} of {total}…",
  "Format",
  "Plain Text",
  "HTML",
  "Page separators",
  "Join lines into paragraphs",
  "Page {number}",
  "Output",
  "Copy",
  "Copied",
  "Download",
  "Statistics",
  "Words",
  "Characters",
  "Characters without spaces",
  "Reading time",
  "{count} min",
  "Page count",
  "Page",
  "This PDF has no text layer. It may be a scan, and text in images cannot be extracted here.",
  "Something went wrong. Try again.",
] as const;

export type PdfToTextMessageKey = (typeof pdfToTextMessageKeys)[number];
