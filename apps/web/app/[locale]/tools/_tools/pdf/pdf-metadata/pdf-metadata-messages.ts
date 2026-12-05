import { pdfOpenMessageKeys } from "../shared/pdf-open-messages";

export const pdfMetadataMessageKeys = [
  ...pdfOpenMessageKeys,
  "Document Information",
  "Title",
  "Author",
  "Subject",
  "Keywords",
  "Creator",
  "Producer",
  "Created",
  "Modified",
  "XMP Metadata",
  "Remove XMP metadata",
  "This PDF has no XMP metadata.",
  "Privacy",
  "Remove all metadata",
  "Remove document ID",
  "Removes the document information, the XMP metadata, and, if chosen, the ID that links copies of a file.",
  "Save PDF",
  "Processing…",
  "Something went wrong. Try again.",
] as const;

export type PdfMetadataMessageKey = (typeof pdfMetadataMessageKeys)[number];
