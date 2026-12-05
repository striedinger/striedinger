import { classifyCell, parseIsoDate } from "../shared/infer-cell-value";

export interface StudioColumn {
  id: number;
  name: string;
}

export interface StudioRow {
  cells: string[];
  id: number;
}

/** The table being edited; rows store cells in column order. */
export interface StudioTable {
  columns: StudioColumn[];
  nextId: number;
  rows: StudioRow[];
}

export type TextCase = "lower" | "title" | "upper";

/** A column id, or `all` for every column. */
export type ColumnTarget = number | "all";

export type TableOperation =
  | { type: "changeCase"; target: ColumnTarget; textCase: TextCase }
  | { type: "collapseSpaces"; target: ColumnTarget }
  | { type: "deleteColumn"; columnId: number }
  | { type: "fillEmpty"; target: ColumnTarget; value: string }
  | {
      type: "findReplace";
      target: ColumnTarget;
      find: string;
      replace: string;
      matchCase: boolean;
      useRegex: boolean;
    }
  | { type: "mergeColumns"; columnIds: number[]; separator: string; name: string }
  | { type: "moveColumn"; columnId: number; offset: -1 | 1 }
  | { type: "removeDuplicates"; keyColumnIds: number[] }
  | { type: "removeEmptyColumns" }
  | { type: "removeEmptyRows" }
  | { type: "renameColumn"; columnId: number; name: string }
  | { type: "splitColumn"; columnId: number; delimiter: string; parts: number }
  | { type: "trim"; target: ColumnTarget };

export interface OperationResult {
  /** Cells, rows, or columns the operation changed or removed. */
  changedCount: number;
  table: StudioTable;
}

function nameUnnamedColumn(position: number) {
  return `Column ${position}`;
}

/**
 * Builds a table from parsed rows, padding short rows so every row has every column.
 * `nameColumn` names columns without a header from their 1-based position.
 */
export function createStudioTable(
  rows: readonly (readonly string[])[],
  hasHeader: boolean,
  nameColumn: (position: number) => string = nameUnnamedColumn,
): StudioTable {
  const width = rows.reduce(function widest(max, row) {
    return Math.max(max, row.length);
  }, 0);
  const [headerRow = []] = rows;
  const columns = Array.from({ length: width }, function createColumn(_, index) {
    const header = hasHeader ? headerRow[index]?.trim() : undefined;
    return {
      id: index,
      name: header === undefined || header === "" ? nameColumn(index + 1) : header,
    };
  });
  const dataRows = hasHeader ? rows.slice(1) : rows;
  return {
    columns,
    nextId: Math.max(width, dataRows.length),
    rows: dataRows.map(function createRow(row, index) {
      return {
        id: index,
        cells: columns.map(function readCell(_, columnIndex) {
          return row[columnIndex] ?? "";
        }),
      };
    }),
  };
}

function getColumnIndexes(table: StudioTable, target: ColumnTarget) {
  if (target === "all") {
    return table.columns.map(function toIndex(_, index) {
      return index;
    });
  }
  const index = table.columns.findIndex(function matchesId(column) {
    return column.id === target;
  });
  return index === -1 ? [] : [index];
}

function mapCells(
  table: StudioTable,
  target: ColumnTarget,
  transform: (cell: string) => string,
): OperationResult {
  const indexes = getColumnIndexes(table, target);
  let changedCount = 0;
  const rows = table.rows.map(function transformRow(row) {
    let changed = false;
    const cells = [...row.cells];
    for (const index of indexes) {
      const cell = cells[index] ?? "";
      const next = transform(cell);
      if (next !== cell) {
        cells[index] = next;
        changed = true;
        changedCount += 1;
      }
    }
    return changed ? { ...row, cells } : row;
  });
  return { changedCount, table: { ...table, rows } };
}

function toTitleCase(text: string) {
  return text
    .toLowerCase()
    .replaceAll(/(^|[\s\-_/])(\p{L})/gu, function capitalize(_, separator: string, letter: string) {
      return `${separator}${letter.toUpperCase()}`;
    });
}

function escapeRegExp(text: string) {
  return text.replaceAll(/[$()*+.?[\\\]^{|}]/g, "\\$&");
}

/** A find-and-replace pattern, or `undefined` for an invalid regular expression. */
export function createFindPattern(find: string, matchCase: boolean, useRegex: boolean) {
  try {
    return new RegExp(useRegex ? find : escapeRegExp(find), matchCase ? "gu" : "giu");
  } catch {
    return undefined;
  }
}

function moveItem<Item>(items: readonly Item[], from: number, to: number) {
  const next = [...items];
  const [moved] = next.splice(from, 1);
  if (moved !== undefined) next.splice(to, 0, moved);
  return next;
}

function removeColumnsAt(table: StudioTable, indexes: ReadonlySet<number>): StudioTable {
  function keep(_: unknown, index: number) {
    return !indexes.has(index);
  }
  return {
    ...table,
    columns: table.columns.filter(keep),
    rows: table.rows.map(function removeCells(row) {
      return { ...row, cells: row.cells.filter(keep) };
    }),
  };
}

/** Applies one cleaning or restructuring operation, returning a new table. */
export function applyTableOperation(
  table: StudioTable,
  operation: TableOperation,
): OperationResult {
  switch (operation.type) {
    case "trim":
      return mapCells(table, operation.target, function trimCell(cell) {
        return cell.trim();
      });
    case "collapseSpaces":
      return mapCells(table, operation.target, function collapseCell(cell) {
        return cell.replaceAll(/\s+/g, " ").trim();
      });
    case "changeCase":
      return mapCells(table, operation.target, function changeCell(cell) {
        if (operation.textCase === "upper") return cell.toUpperCase();
        if (operation.textCase === "lower") return cell.toLowerCase();
        return toTitleCase(cell);
      });
    case "fillEmpty":
      return mapCells(table, operation.target, function fillCell(cell) {
        return cell.trim() === "" ? operation.value : cell;
      });
    case "findReplace": {
      if (!operation.find) return { changedCount: 0, table };
      const pattern = createFindPattern(operation.find, operation.matchCase, operation.useRegex);
      if (!pattern) return { changedCount: 0, table };
      return mapCells(table, operation.target, function replaceCell(cell) {
        return cell.replace(
          pattern,
          operation.useRegex ? operation.replace : operation.replace.replaceAll("$", "$$$$"),
        );
      });
    }
    case "removeEmptyRows": {
      const rows = table.rows.filter(function hasContent(row) {
        return row.cells.some(function isFilled(cell) {
          return cell.trim() !== "";
        });
      });
      return { changedCount: table.rows.length - rows.length, table: { ...table, rows } };
    }
    case "removeEmptyColumns": {
      const emptyIndexes = new Set(
        table.columns
          .map(function toIndex(_, index) {
            return index;
          })
          .filter(function isEmpty(index) {
            return table.rows.every(function hasNoValue(row) {
              return (row.cells[index] ?? "").trim() === "";
            });
          }),
      );
      return { changedCount: emptyIndexes.size, table: removeColumnsAt(table, emptyIndexes) };
    }
    case "removeDuplicates": {
      const keyIndexes = operation.keyColumnIds.flatMap(function toIndexes(columnId) {
        return getColumnIndexes(table, columnId);
      });
      const seen = new Set<string>();
      const rows = table.rows.filter(function isFirstOccurrence(row) {
        const key = JSON.stringify(
          keyIndexes.length > 0
            ? keyIndexes.map(function readKey(index) {
                return row.cells[index] ?? "";
              })
            : row.cells,
        );
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
      });
      return { changedCount: table.rows.length - rows.length, table: { ...table, rows } };
    }
    case "renameColumn":
      return {
        changedCount: 1,
        table: {
          ...table,
          columns: table.columns.map(function renameColumn(column) {
            return column.id === operation.columnId ? { ...column, name: operation.name } : column;
          }),
        },
      };
    case "deleteColumn":
      return {
        changedCount: 1,
        table: removeColumnsAt(table, new Set(getColumnIndexes(table, operation.columnId))),
      };
    case "moveColumn": {
      const [from] = getColumnIndexes(table, operation.columnId);
      const to = from === undefined ? -1 : from + operation.offset;
      if (from === undefined || to < 0 || to >= table.columns.length)
        return { changedCount: 0, table };
      return {
        changedCount: 1,
        table: {
          ...table,
          columns: moveItem(table.columns, from, to),
          rows: table.rows.map(function moveCell(row) {
            return { ...row, cells: moveItem(row.cells, from, to) };
          }),
        },
      };
    }
    case "splitColumn": {
      const [index] = getColumnIndexes(table, operation.columnId);
      const column = index === undefined ? undefined : table.columns[index];
      if (index === undefined || !column || !operation.delimiter) return { changedCount: 0, table };
      const parts = Math.min(50, Math.max(2, Math.floor(operation.parts)));
      let nextId = table.nextId;
      const newColumns = Array.from({ length: parts }, function createColumn(_, part) {
        nextId += 1;
        return { id: nextId, name: `${column.name} ${part + 1}` };
      });
      let changedCount = 0;
      const rows = table.rows.map(function splitRow(row) {
        const pieces = (row.cells[index] ?? "").split(operation.delimiter);
        const split = [
          ...pieces.slice(0, parts - 1),
          pieces.slice(parts - 1).join(operation.delimiter),
        ];
        if (pieces.length > 1) changedCount += 1;
        const cells = [...row.cells];
        cells.splice(
          index,
          1,
          ...newColumns.map(function readPiece(_, part) {
            return (split[part] ?? "").trim();
          }),
        );
        return { ...row, cells };
      });
      const columns = [...table.columns];
      columns.splice(index, 1, ...newColumns);
      return { changedCount, table: { columns, rows, nextId } };
    }
    case "mergeColumns": {
      const indexes = operation.columnIds.flatMap(function toIndexes(columnId) {
        return getColumnIndexes(table, columnId);
      });
      if (indexes.length < 2) return { changedCount: 0, table };
      const nextId = table.nextId + 1;
      const firstPosition = Math.min(...indexes);
      const removed = new Set(indexes);
      const columns = table.columns.filter(function keep(_, index) {
        return !removed.has(index);
      });
      const insertAt = firstPosition;
      const name =
        operation.name.trim() ||
        indexes
          .map(function readName(index) {
            return table.columns[index]?.name ?? "";
          })
          .join(" ");
      columns.splice(insertAt, 0, { id: nextId, name });
      const rows = table.rows.map(function mergeRow(row) {
        const merged = indexes
          .map(function readCell(index) {
            return row.cells[index] ?? "";
          })
          .filter(function isFilled(cell) {
            return cell !== "";
          })
          .join(operation.separator);
        const cells = row.cells.filter(function keep(_, index) {
          return !removed.has(index);
        });
        cells.splice(insertAt, 0, merged);
        return { ...row, cells };
      });
      return { changedCount: table.rows.length, table: { columns, rows, nextId } };
    }
  }
}

/** An operation and the table it applies to, for a worker. */
export interface TableOperationRequest {
  operation: TableOperation;
  table: StudioTable;
}

/** Applies a {@link TableOperationRequest}, for a worker. */
export function applyTableOperationRequest({ operation, table }: TableOperationRequest) {
  return applyTableOperation(table, operation);
}

/** True when an operation runs a regular expression from the person over the table. */
export function runsPattern(operation: TableOperation) {
  return operation.type === "findReplace" && operation.useRegex && operation.find !== "";
}

type SortDirection = "ascending" | "descending";

const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: "base" });

/** Compares two cells by number, date, or text, depending on what both contain. */
function compareCells(left: string, right: string) {
  const leftKind = classifyCell(left);
  const rightKind = classifyCell(right);
  if (leftKind === "empty" || rightKind === "empty") {
    return leftKind === rightKind ? 0 : leftKind === "empty" ? 1 : -1;
  }
  const leftNumeric = leftKind === "integer" || leftKind === "number";
  const rightNumeric = rightKind === "integer" || rightKind === "number";
  if (leftNumeric && rightNumeric) return Number(left) - Number(right);
  if (leftKind === "date" && rightKind === "date") return parseIsoDate(left) - parseIsoDate(right);
  return collator.compare(left, right);
}

export type FilterMode = "contains" | "equals" | "regex";

/** Rows to test against a regular expression, narrowed to the cells the filter reads. */
export interface PatternFilterRequest {
  pattern: string;
  rows: StudioRow[];
}

/**
 * The request for a regular expression filter over one or all columns, or `undefined` when the
 * pattern is not a valid regular expression.
 */
export function createPatternFilterRequest(
  table: StudioTable,
  columnId: ColumnTarget,
  pattern: string,
): PatternFilterRequest | undefined {
  if (!createFindPattern(pattern, false, true)) return undefined;
  if (columnId === "all") return { pattern, rows: table.rows };
  const [index] = getColumnIndexes(table, columnId);
  if (index === undefined) return { pattern, rows: [] };
  return {
    pattern,
    rows: table.rows.map(function narrowRow(row) {
      return { id: row.id, cells: [row.cells[index] ?? ""] };
    }),
  };
}

/** The ids of rows with a cell that matches the pattern, ignoring case. */
export function findRowsMatchingPattern({ pattern, rows }: PatternFilterRequest): number[] {
  const expression = createFindPattern(pattern, false, true);
  if (!expression) return [];
  return rows
    .filter(function matchesPattern(row) {
      return row.cells.some(function cellMatches(cell) {
        expression.lastIndex = 0;
        return expression.test(cell);
      });
    })
    .map(function readId(row) {
      return row.id;
    });
}

/** Keeps rows by a literal value in one or all columns, or by ids a pattern filter matched. */
export type ColumnFilter =
  | { columnId: ColumnTarget; mode: "contains" | "equals"; value: string }
  | { mode: "matchingRows"; rowIds: ReadonlySet<number> };

export interface TableView {
  columnFilter: ColumnFilter | undefined;
  search: string;
  sort: { columnId: number; direction: SortDirection } | undefined;
}

function createRowFilter(table: StudioTable, filter: ColumnFilter | undefined) {
  if (!filter) return undefined;
  if (filter.mode === "matchingRows") {
    const { rowIds } = filter;
    return function isMatchingRow(row: StudioRow) {
      return rowIds.has(row.id);
    };
  }
  if (!filter.value) return undefined;
  const indexes = getColumnIndexes(table, filter.columnId);
  const value = filter.value.toLowerCase();
  const trimmedValue = value.trim();
  function matchesCell(cell: string) {
    return filter?.mode === "equals"
      ? cell.trim().toLowerCase() === trimmedValue
      : cell.toLowerCase().includes(value);
  }
  return function hasMatchingCell(row: StudioRow) {
    return indexes.some(function cellMatches(index) {
      return matchesCell(row.cells[index] ?? "");
    });
  };
}

/** The rows a view shows: filtered by the global search and column filter, then sorted. */
export function getVisibleRows(table: StudioTable, view: TableView): StudioRow[] {
  const search = view.search.trim().toLowerCase();
  const rowFilter = createRowFilter(table, view.columnFilter);

  const rows = table.rows.filter(function isVisible(row) {
    if (
      search &&
      !row.cells.some(function containsSearch(cell) {
        return cell.toLowerCase().includes(search);
      })
    ) {
      return false;
    }
    return rowFilter ? rowFilter(row) : true;
  });

  const sort = view.sort;
  if (!sort) return rows;
  const [sortIndex] = getColumnIndexes(table, sort.columnId);
  if (sortIndex === undefined) return rows;
  const direction = sort.direction === "ascending" ? 1 : -1;
  return rows.toSorted(function compareRows(left, right) {
    const leftCell = left.cells[sortIndex] ?? "";
    const rightCell = right.cells[sortIndex] ?? "";
    const leftEmpty = leftCell.trim() === "";
    const rightEmpty = rightCell.trim() === "";
    if (leftEmpty || rightEmpty) return leftEmpty === rightEmpty ? 0 : leftEmpty ? 1 : -1;
    return compareCells(leftCell, rightCell) * direction;
  });
}
