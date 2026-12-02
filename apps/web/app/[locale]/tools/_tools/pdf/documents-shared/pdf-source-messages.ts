export const pdfSourceMessageKeys = [
  "Choose PDF",
  "Open a PDF",
  "Choose a PDF or drop it anywhere on this screen.",
  "Drop the PDF to open it",
  "Your files stay on this device.",
  "Choose Another",
  "1 page",
  "{count} pages",
  "Opening…",
  "This PDF is protected. Enter its password to open it.",
  "That password is incorrect. Try again.",
  "Password",
  "Unlock",
  "This PDF is too large to open here.",
  "This file could not be read.",
] as const;

export type PdfSourceMessageKey = (typeof pdfSourceMessageKeys)[number];
