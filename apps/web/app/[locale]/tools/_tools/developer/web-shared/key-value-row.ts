export interface KeyValueRow {
  readonly enabled: boolean;
  readonly id: string;
  readonly key: string;
  readonly value: string;
}

let rowCount = 0;

export function createKeyValueRow(key = "", value = "", enabled = true): KeyValueRow {
  rowCount += 1;
  return { enabled, id: `row-${rowCount}`, key, value };
}

export function getActivePairs(rows: readonly KeyValueRow[]) {
  return rows
    .filter(function isActive(row) {
      return row.enabled && row.key.trim() !== "";
    })
    .map(function toPair(row): [string, string] {
      return [row.key.trim(), row.value];
    });
}
