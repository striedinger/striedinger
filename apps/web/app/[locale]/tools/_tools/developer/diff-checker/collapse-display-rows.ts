import type { DiffDisplayItem, DiffRow } from "./diff-run";

import { collapseUnchangedRows } from "./diff-run";

const renderedItemLimit = 3_000;
const contextLines = 3;

export function collapseDisplayRows(rows: readonly DiffRow[], hideUnchanged: boolean) {
  const items: DiffDisplayItem[] = hideUnchanged
    ? collapseUnchangedRows(rows, contextLines)
    : rows.map(function wrapRow(row) {
        return { kind: "row", row };
      });
  return {
    items: items.slice(0, renderedItemLimit),
    truncated: items.length > renderedItemLimit,
  };
}
