import type { ToolFilePickerLabels } from "../../../../../../components/tools/tool-file-picker";
import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { PdfOpenStatusLabels } from "./pdf-open-status";

/**
 * The strings every single-PDF tool needs to choose, unlock, and open a file. Spread them into
 * a tool's message keys; the pages catalog defines the ones the common catalog does not.
 */
export const pdfOpenMessageKeys = [
  "Select PDF",
  "Choose a PDF",
  "Drop a PDF here or choose one from your device.",
  "Drop files to add them",
  "Your files stay on this device.",
  "Choose Another",
  "Opening PDF…",
  "This PDF is encrypted. Enter its password to open it.",
  "PDF password",
  "Unlock PDF",
  "That password is incorrect.",
  "This file could not be read.",
] as const;

type PdfOpenMessageKey = (typeof pdfOpenMessageKeys)[number];

/** The empty-state labels for choosing one PDF. */
export function getPdfPickerLabels(
  messages: ToolMessages<PdfOpenMessageKey>,
): ToolFilePickerLabels {
  return {
    choose: messages["Select PDF"],
    description: messages["Drop a PDF here or choose one from your device."],
    drop: messages["Drop files to add them"],
    note: messages["Your files stay on this device."],
    title: messages["Choose a PDF"],
  };
}

/** The labels of `PdfOpenStatus`. */
export function getPdfOpenLabels(messages: ToolMessages<PdfOpenMessageKey>): PdfOpenStatusLabels {
  return {
    description: messages["This PDF is encrypted. Enter its password to open it."],
    incorrect: messages["That password is incorrect."],
    opening: messages["Opening PDF…"],
    password: messages["PDF password"],
    unlock: messages["Unlock PDF"],
    unreadable: messages["This file could not be read."],
  };
}
