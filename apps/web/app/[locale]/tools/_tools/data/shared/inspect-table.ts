import type { DelimitedParseResult } from "./delimited-text";

export interface TableInspection {
  duplicateHeaders: string[];
  emptyHeaderCount: number;
  issues: DelimitedParseResult["issues"];
  raggedRows: Array<{ cellCount: number; line: number }>;
  expectedCellCount: number;
}

const maximumReportedRows = 200;

export function inspectTable(parsed: DelimitedParseResult, hasHeader: boolean): TableInspection {
  const [firstRow = []] = parsed.rows;
  const expectedCellCount = firstRow.length;
  const raggedRows: TableInspection["raggedRows"] = [];
  for (const [index, row] of parsed.rows.entries()) {
    if (row.length !== expectedCellCount && raggedRows.length < maximumReportedRows) {
      raggedRows.push({ line: parsed.lines[index] ?? index + 1, cellCount: row.length });
    }
  }
  const seen = new Set<string>();
  const duplicates = new Set<string>();
  let emptyHeaderCount = 0;
  if (hasHeader) {
    for (const header of firstRow) {
      const name = header.trim();
      if (name === "") emptyHeaderCount += 1;
      else if (seen.has(name)) duplicates.add(name);
      seen.add(name);
    }
  }
  return {
    duplicateHeaders: [...duplicates],
    emptyHeaderCount,
    expectedCellCount,
    issues: parsed.issues.slice(0, maximumReportedRows),
    raggedRows,
  };
}
