import type { DelimiterChoice } from "./delimited-text";
import type { TableInspection } from "./inspect-table";

import { parseDelimitedText } from "./delimited-text";
import { inspectTable } from "./inspect-table";

export interface ParseTableRequest {
  readonly delimiter: DelimiterChoice;
  readonly hasHeader: boolean;
  readonly text: string;
}

export interface ParsedTable {
  readonly delimiter: string;
  readonly inspection: TableInspection;
  readonly rows: readonly string[][];
}

export function parseTableRequest({ delimiter, hasHeader, text }: ParseTableRequest): ParsedTable {
  const parsed = parseDelimitedText(text, delimiter);
  return {
    delimiter: parsed.delimiter,
    inspection: inspectTable(parsed, hasHeader),
    rows: parsed.rows,
  };
}
