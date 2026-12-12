export function toCsv(rows: readonly (readonly (string | number)[])[]) {
  return rows
    .map(function formatRow(row) {
      return row.map(formatCell).join(",");
    })
    .join("\r\n");
}

function formatCell(cell: string | number) {
  if (typeof cell === "number") return String(cell);
  const guarded = /^[=+\-@\t\r]/.test(cell) ? `'${cell}` : cell;
  return /[",\r\n]/.test(guarded) ? `"${guarded.replaceAll('"', '""')}"` : guarded;
}
