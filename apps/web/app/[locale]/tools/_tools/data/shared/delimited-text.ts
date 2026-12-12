import Papa from "papaparse";

export type DelimiterChoice = "auto" | "," | ";" | "\t" | "|";

interface DelimitedParseIssue {
  readonly line: number;
  readonly kind: "malformed-quotes" | "unterminated-quote";
}

export interface DelimitedParseResult {
  readonly delimiter: string;
  readonly issues: readonly DelimitedParseIssue[];
  readonly lines: readonly number[];
  readonly rows: readonly string[][];
}

const delimitersToGuess = [",", ";", "\t", "|"];

export function parseDelimitedText(text: string, delimiter: DelimiterChoice): DelimitedParseResult {
  const source = text.startsWith("﻿") ? text.slice(1) : text;
  const rows: string[][] = [];
  const lines: number[] = [];
  const issues: DelimitedParseIssue[] = [];
  let detectedDelimiter: string = delimiter === "auto" ? "," : delimiter;
  let lineCursor = 0;
  let line = 1;

  function advanceLineTo(offset: number) {
    for (let index = lineCursor; index < offset && index < source.length; index += 1) {
      if (source[index] === "\n") line += 1;
    }
    lineCursor = Math.max(lineCursor, offset);
  }

  Papa.parse<string[]>(source, {
    delimiter: delimiter === "auto" ? "" : delimiter,
    delimitersToGuess,
    skipEmptyLines: false,
    step: function collectRow<ResultType extends Papa.ParseStepResult<string[]>>(
      result: Readonly<ResultType>,
    ) {
      const rowLine = line;
      advanceLineTo(result.meta.cursor);
      const row = result.data;
      detectedDelimiter = result.meta.delimiter;
      for (const error of result.errors) {
        if (error.code === "MissingQuotes")
          issues.push({ line: rowLine, kind: "unterminated-quote" });
        if (error.code === "InvalidQuotes")
          issues.push({ line: rowLine, kind: "malformed-quotes" });
      }
      if (row.length === 1 && row[0] === "") return;
      rows.push(row);
      lines.push(rowLine);
    },
  });

  return { delimiter: detectedDelimiter, issues, lines, rows };
}

export type QuoteStyle = "all" | "minimal";

export interface DelimitedWriteOptions {
  readonly delimiter: string;
  readonly lineEnding: "\n" | "\r\n";
  readonly quoteStyle: QuoteStyle;
}

export function writeDelimitedText(
  rows: readonly (readonly string[])[],
  { delimiter, lineEnding, quoteStyle }: DelimitedWriteOptions,
) {
  return rows
    .map(function writeRow(row) {
      return row
        .map(function writeField(field) {
          const needsQuotes =
            quoteStyle === "all" ||
            field.includes(delimiter) ||
            field.includes('"') ||
            field.includes("\n") ||
            field.includes("\r") ||
            field !== field.trim();
          return needsQuotes ? `"${field.replaceAll('"', '""')}"` : field;
        })
        .join(delimiter);
    })
    .join(lineEnding);
}
