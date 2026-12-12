import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { TextSourceLabels } from "./text-source-pane";

export const textSourceMessageKeys = [
  "Clear",
  "Sample",
  "Copy",
  "Copied",
  "Download",
  "Drop files to add them",
  "This file could not be read.",
  "Everything runs on this device. Nothing is uploaded.",
  "Open File",
  "Files up to {size} can be opened.",
  "Showing the first {count} characters. Copy or download the full output.",
] as const;

type TextSourceMessageKey = (typeof textSourceMessageKeys)[number];

export function getTextSourceLabels(
  messages: ToolMessages<TextSourceMessageKey>,
  placeholder: string,
): TextSourceLabels {
  return {
    clear: messages.Clear,
    drop: messages["Drop files to add them"],
    open: messages["Open File"],
    placeholder,
    sample: messages.Sample,
    tooLarge: messages["Files up to {size} can be opened."],
    unreadable: messages["This file could not be read."],
  };
}

export function getOutputLabels(messages: ToolMessages<TextSourceMessageKey>) {
  return {
    copy: messages.Copy,
    copied: messages.Copied,
    download: messages.Download,
    truncated: messages["Showing the first {count} characters. Copy or download the full output."],
  };
}
