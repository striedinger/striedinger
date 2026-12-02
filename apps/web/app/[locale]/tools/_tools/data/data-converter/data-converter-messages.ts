import { delimiterMessageKeys } from "../shared/delimiter-messages";
import { jsonErrorMessageKeys } from "../shared/json-error-messages";
import { textSourceMessageKeys } from "../shared/text-source-messages";

export const dataConverterMessageKeys = [
  ...jsonErrorMessageKeys,
  ...textSourceMessageKeys,
  ...delimiterMessageKeys,
  "Input",
  "Output",
  "Format",
  "Something went wrong. Try again.",
  "The input is too large. The limit is {size}.",
  "Paste CSV, TSV, JSON, NDJSON, YAML, or XML",
  "Detected {format}",
  "{rows} rows × {columns} columns",
  "First row is a header",
  "Detect numbers, booleans, and null",
  "Custom delimiter",
  "Markdown table",
  "HTML table",
  "Quoting",
  "Only when needed",
  "Every field",
  "Line endings",
  "Write a header row",
  "Rows as",
  "Objects",
  "Arrays",
  "Pretty print",
  "Flatten nested objects",
  "SQL dialect",
  "Table name",
  "Include CREATE TABLE",
  "Rows per INSERT",
  "Line {line} is not valid JSON.",
  "Line {line}, column {column}: invalid YAML.",
  "Line {line}: invalid XML.",
] as const;

export type DataConverterMessageKey = (typeof dataConverterMessageKeys)[number];
