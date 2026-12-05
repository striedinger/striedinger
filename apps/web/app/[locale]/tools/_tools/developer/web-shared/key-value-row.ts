/** One editable name and value pair, such as a header, query parameter, or form field. */
export interface KeyValueRow {
  enabled: boolean;
  id: string;
  key: string;
  value: string;
}

let rowCount = 0;

export function createKeyValueRow(key = "", value = "", enabled = true): KeyValueRow {
  rowCount += 1;
  return { enabled, id: `row-${rowCount}`, key, value };
}

/** The pairs of the enabled rows that have a name. */
export function getActivePairs(rows: readonly KeyValueRow[]) {
  return rows
    .filter(function isActive(row) {
      return row.enabled && row.key.trim() !== "";
    })
    .map(function toPair(row): [string, string] {
      return [row.key.trim(), row.value];
    });
}
