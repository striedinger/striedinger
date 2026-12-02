import { pageRangeMessageKeys } from "../shared/page-range-messages";
import { pdfOpenMessageKeys } from "../shared/pdf-open-messages";

export const pdfOrganizeMessageKeys = [
  ...pdfOpenMessageKeys,
  ...pageRangeMessageKeys,
  "Selection",
  "Select All",
  "Select None",
  "Odd Pages",
  "Even Pages",
  "Blank Pages",
  "Pages to select",
  "Select",
  "Finding blank pages…",
  "No blank pages found.",
  "{count} selected",
  "Rotate Left",
  "Rotate Right",
  "Duplicate",
  "Delete",
  "Move Earlier",
  "Move Later",
  "Reverse Order",
  "Insert Blank Page",
  "Add PDF",
  "Undo",
  "Page actions",
  "Page {number}",
  "Blank page",
  "Tap pages to select them. Shift-click selects a range. Drag pages, or use Move Earlier and Move Later, to reorder.",
  "Extract Selected",
  "Save PDF",
  "Processing…",
  "Something went wrong. Try again.",
  "This added PDF is encrypted. Enter its password to add it.",
] as const;

export type PdfOrganizeMessageKey = (typeof pdfOrganizeMessageKeys)[number];
