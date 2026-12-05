import { pdfOpenMessageKeys } from "../shared/pdf-open-messages";

export const pdfViewerMessageKeys = [
  ...pdfOpenMessageKeys,
  "Page {number}",
  "Page {number} of {count}",
  "Page number",
  "of {count}",
  "Previous Page",
  "Next Page",
  "Zoom In",
  "Zoom Out",
  "Zoom",
  "Fit Width",
  "Fit Page",
  "Search",
  "Find in document",
  "Previous Match",
  "Next Match",
  "Close Search",
  "{current} of {total}",
  "No matches",
  "Indexing page {current} of {total}…",
  "Outline",
  "Show Outline",
  "Hide Outline",
  "This PDF has no outline.",
  "Present",
  "Exit Presentation",
  "Presenting. Use the arrow keys or Space to move, B for a black screen, W for a white screen, and Escape to exit.",
] as const;

export type PdfViewerMessageKey = (typeof pdfViewerMessageKeys)[number];
