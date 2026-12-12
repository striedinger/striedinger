import { downloadBlob } from "../../../../../../lib/download-blob";

type CsvCell = string | number;

function escapeCsvCell(cell: CsvCell) {
  const text = typeof cell === "number" ? (Number.isFinite(cell) ? String(cell) : "") : cell;
  return /[",\n\r]/u.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}

function toCsv(rows: readonly (readonly CsvCell[])[]) {
  return rows
    .map(function serializeRow(row) {
      return row
        .map(function mapEscapeCsvCell(entryValue) {
          return escapeCsvCell(entryValue);
        })
        .join(",");
    })
    .join("\r\n");
}

export function downloadCsv(fileName: string, rows: readonly (readonly CsvCell[])[]) {
  downloadBlob(new Blob(["﻿", toCsv(rows)], { type: "text/csv;charset=utf-8" }), fileName);
}

export function roundForCsv(value: number, fractionDigits = 2) {
  return Number.isFinite(value) ? Number(value.toFixed(fractionDigits)) : "";
}
