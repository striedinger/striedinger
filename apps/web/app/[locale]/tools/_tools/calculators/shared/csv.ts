import { downloadBlob } from "../../../../../../lib/download-blob";

type CsvCell = string | number;

function escapeCsvCell(cell: CsvCell) {
  const text = typeof cell === "number" ? (Number.isFinite(cell) ? String(cell) : "") : cell;
  return /[",\n\r]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}

/** Serializes rows as RFC 4180 CSV with CRLF line endings. */
export function toCsv(rows: readonly (readonly CsvCell[])[]) {
  return rows
    .map(function serializeRow(row) {
      return row.map(escapeCsvCell).join(",");
    })
    .join("\r\n");
}

/** Saves rows as a CSV file that spreadsheet apps open with UTF-8 text intact. */
export function downloadCsv(fileName: string, rows: readonly (readonly CsvCell[])[]) {
  downloadBlob(new Blob(["﻿", toCsv(rows)], { type: "text/csv;charset=utf-8" }), fileName);
}

/** Rounds a money amount to cents for CSV output. */
export function roundForCsv(value: number, fractionDigits = 2) {
  return Number.isFinite(value) ? Number(value.toFixed(fractionDigits)) : "";
}
