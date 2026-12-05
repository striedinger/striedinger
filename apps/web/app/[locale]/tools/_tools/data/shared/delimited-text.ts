import Papa from "papaparse";

/** A delimiter a tool offers, with `auto` detecting it from the text. */
export type DelimiterChoice = "auto" | "," | ";" | "\t" | "|";

interface DelimitedParseIssue {
  /** 1-based line the row starts on. */
  line: number;
  kind: "malformed-quotes" | "unterminated-quote";
}

export interface DelimitedParseResult {
  delimiter: string;
  issues: DelimitedParseIssue[];
  /** 1-based line each row starts on. */
  lines: number[];
  rows: string[][];
}

const delimitersToGuess = [",", ";", "\t", "|"];

/** Parses CSV, TSV, or any delimited text into rows, skipping blank lines. */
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
    step: function collectRow(result) {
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

/** How a writer quotes fields: only where needed, or every field. */
export type QuoteStyle = "all" | "minimal";

export interface DelimitedWriteOptions {
  delimiter: string;
  lineEnding: "\n" | "\r\n";
  quoteStyle: QuoteStyle;
}

/** Writes rows as delimited text, quoting fields that contain delimiters, quotes, or line breaks. */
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
