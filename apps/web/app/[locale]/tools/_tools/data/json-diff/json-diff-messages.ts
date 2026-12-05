import { jsonErrorMessageKeys } from "../shared/json-error-messages";

export const jsonDiffMessageKeys = [
  ...jsonErrorMessageKeys,
  "Copy",
  "Copied",
  "Download",
  "Options",
  "Sample",
  "Something went wrong. Try again.",
  "Everything runs on this device. Nothing is uploaded.",
  "Original",
  "Modified",
  "Paste the original JSON",
  "Paste the modified JSON",
  "Ignore array order",
  "Numeric tolerance",
  "View",
  "Changes",
  "Side by Side",
  "JSON Patch",
  "The documents are equal.",
  "{added} added, {removed} removed, {changed} changed",
  "Added",
  "Removed",
  "Changed",
  "Showing the first {count} changes.",
  "Showing the first {count} lines.",
  "The input is too large. The limit is {size}.",
  "Showing the first {count} characters. Copy or download the full output.",
] as const;

export type JsonDiffMessageKey = (typeof jsonDiffMessageKeys)[number];
