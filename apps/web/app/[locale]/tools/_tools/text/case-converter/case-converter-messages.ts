export const caseConverterMessageKeys = [
  "Input",
  "Output",
  "Copy",
  "Copied",
  "Everything runs on this device. Nothing is uploaded.",
  "Type or paste text to convert",
  "Case",
  "UPPERCASE",
  "lowercase",
  "Title Case",
  "Sentence case",
  "camelCase",
  "PascalCase",
  "snake_case",
  "kebab-case",
  "CONSTANT_CASE",
  "dot.case",
  "path/case",
  "URL slug",
] as const;

export type CaseConverterMessageKey = (typeof caseConverterMessageKeys)[number];
