import { pdfOpenMessageKeys } from "../shared/pdf-open-messages";

export const pdfImagesMessageKeys = [
  ...pdfOpenMessageKeys,
  "Images",
  "Reading image {current} of {total}…",
  "Decoding images on page {number}…",
  "This PDF has no embedded images. Text and vector drawings are not images.",
  "{width} × {height} px",
  "Pages {range}",
  "Page {number}",
  "Original JPEG",
  "Converted to PNG",
  "This image could not be decoded.",
  "Select All",
  "Deselect All",
  "{count} selected",
  "Save Selected",
  "Save All",
  "Hide images smaller than 32 px",
  "Download",
  "Processing…",
  "Something went wrong. Try again.",
] as const;

export type PdfImagesMessageKey = (typeof pdfImagesMessageKeys)[number];
