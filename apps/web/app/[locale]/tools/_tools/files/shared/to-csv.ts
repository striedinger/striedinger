export function toCsv(rows: readonly (readonly (string | number)[])[]) {
  return rows
    .map(function formatRow(row) {
      return row
        .map(function mapFormatCell(entryValue) {
          return formatCell(entryValue);
        })
        .join(",");
    })
    .join("\r\n");
}

function formatCell(cell: string | number) {
  if (typeof cell === "number") return String(cell);
  const guarded = /^[=+\-@\t\r]/u.test(cell) ? `'${cell}` : cell;
  return /[",\r\n]/u.test(guarded) ? `"${guarded.replaceAll('"', '""')}"` : guarded;
}
