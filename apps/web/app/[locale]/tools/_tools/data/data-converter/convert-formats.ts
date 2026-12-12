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

interface ConvertOptions {
  readonly batchSize: number;
  readonly flattenNested: boolean;
  readonly hasHeader: boolean;
  readonly includeCreateTable: boolean;
  readonly inferTypes: boolean;
  readonly inputDelimiter: DelimiterChoice;
  readonly inputFormat: InputFormat;
  readonly jsonShape: "arrays" | "objects";
  readonly lineEnding: "\n" | "\r\n";
  readonly outputDelimiter: string;
  readonly outputFormat: OutputFormat;
  readonly prettyJson: boolean;
  readonly quoteStyle: QuoteStyle;
  readonly sqlDialect: SqlDialect;
  readonly tableName: string;
  readonly writeHeader: boolean;
}

export interface ConvertRequest extends ConvertOptions {
  readonly input: string;
}

export type ConvertError =
  | { readonly kind: "json"; readonly error: JsonSyntaxError }
  | { readonly kind: "ndjson"; readonly line: number }
  | { readonly kind: "xml"; readonly line: number }
  | { readonly kind: "yaml"; readonly line: number; readonly column: number };

export type ConvertResponse =
  | { readonly status: "empty" }
  | {
      readonly status: "invalid";
      readonly detectedFormat: DetectedFormat;
      readonly error: ConvertError;
    }
  | {
      readonly status: "valid";
      readonly columnCount: number;
      readonly detectedFormat: DetectedFormat;
      readonly output: string;
      readonly rowCount: number;
    };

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
