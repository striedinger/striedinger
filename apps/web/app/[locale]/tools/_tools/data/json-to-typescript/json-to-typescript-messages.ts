import { jsonErrorMessageKeys } from "../shared/json-error-messages";

export const jsonToTypeScriptMessageKeys = [
  ...jsonErrorMessageKeys,
  "Input",
  "Output",
  "Options",
  "Copy",
  "Copied",
  "Download",
  "Sample",
  "Something went wrong. Try again.",
  "Everything runs on this device. Nothing is uploaded.",
  "Paste one JSON document, or several as JSON Lines",
  "Root type name",
  "Declarations",
  "Interfaces",
  "Type aliases",
  "Export types",
  "Readonly properties",
  "Optional when missing in some samples",
  "Inferred from {count} samples.",
  "The input is too large. The limit is {size}.",
  "Showing the first {count} characters. Copy or download the full output.",
] as const;

export type JsonToTypeScriptMessageKey = (typeof jsonToTypeScriptMessageKeys)[number];
