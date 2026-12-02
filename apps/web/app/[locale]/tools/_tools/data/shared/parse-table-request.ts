import type { DelimiterChoice } from "./delimited-text";
import type { TableInspection } from "./inspect-table";

import { parseDelimitedText } from "./delimited-text";
import { inspectTable } from "./inspect-table";

export interface ParseTableRequest {
  delimiter: DelimiterChoice;
  hasHeader: boolean;
  text: string;
}

export interface ParsedTable {
  delimiter: string;
  inspection: TableInspection;
  rows: string[][];
}

/** Parses delimited text and inspects it for structural problems, for a table worker. */
export function parseTableRequest({ delimiter, hasHeader, text }: ParseTableRequest): ParsedTable {
  const parsed = parseDelimitedText(text, delimiter);
  return {
    delimiter: parsed.delimiter,
    inspection: inspectTable(parsed, hasHeader),
    rows: parsed.rows,
  };
}
