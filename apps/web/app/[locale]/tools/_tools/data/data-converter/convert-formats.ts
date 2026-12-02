import type { DelimiterChoice, QuoteStyle } from "../shared/delimited-text";
import type { JsonSyntaxError } from "../shared/parse-json-document";
import type { SqlDialect } from "../shared/write-sql";

export const inputFormats = ["auto", "csv", "tsv", "json", "ndjson", "yaml", "xml"] as const;
export type InputFormat = (typeof inputFormats)[number];
export type DetectedFormat = Exclude<InputFormat, "auto">;

export const outputFormats = [
  "csv",
  "tsv",
  "delimited",
  "json",
  "ndjson",
  "yaml",
  "xml",
  "markdown",
  "html",
  "sql",
] as const;
export type OutputFormat = (typeof outputFormats)[number];

export interface ConvertOptions {
  batchSize: number;
  flattenNested: boolean;
  hasHeader: boolean;
  includeCreateTable: boolean;
  inferTypes: boolean;
  inputDelimiter: DelimiterChoice;
  inputFormat: InputFormat;
  jsonShape: "arrays" | "objects";
  lineEnding: "\n" | "\r\n";
  outputDelimiter: string;
  outputFormat: OutputFormat;
  prettyJson: boolean;
  quoteStyle: QuoteStyle;
  sqlDialect: SqlDialect;
  tableName: string;
  writeHeader: boolean;
}

export interface ConvertRequest extends ConvertOptions {
  input: string;
}

export type ConvertError =
  | { kind: "json"; error: JsonSyntaxError }
  | { kind: "ndjson"; line: number }
  | { kind: "xml"; line: number }
  | { kind: "yaml"; line: number; column: number };

export type ConvertResponse =
  | { status: "empty" }
  | { status: "invalid"; detectedFormat: DetectedFormat; error: ConvertError }
  | {
      status: "valid";
      columnCount: number;
      detectedFormat: DetectedFormat;
      output: string;
      rowCount: number;
    };

/** File extension for each output format. */
export const outputExtensions: Readonly<Record<OutputFormat, string>> = {
  csv: "csv",
  tsv: "tsv",
  delimited: "txt",
  json: "json",
  ndjson: "ndjson",
  yaml: "yaml",
  xml: "xml",
  markdown: "md",
  html: "html",
  sql: "sql",
};
