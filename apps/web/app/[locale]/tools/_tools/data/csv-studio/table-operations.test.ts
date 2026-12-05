import { describe, expect, it } from "vitest";

import type { StudioTable, TableView } from "./table-operations";

import {
  applyTableOperation,
  createPatternFilterRequest,
  createStudioTable,
  findRowsMatchingPattern,
  getVisibleRows,
  runsPattern,
} from "./table-operations";

const table = createStudioTable(
  [
    ["name", "city", "amount"],
    ["  Ada  Lovelace ", "london", "10"],
    ["Bob", "Paris", "9"],
    ["", "", ""],
    ["Bob", "paris", "100"],
    ["Bob", "Paris", "9"],
  ],
  true,
);

function cellsOf(result: StudioTable) {
  return result.rows.map(function readCells(row) {
    return row.cells;
  });
}

function namesOf(result: StudioTable) {
  return result.columns.map(function readName(column) {
    return column.name;
  });
}

const noView: TableView = { columnFilter: undefined, search: "", sort: undefined };

describe("table operations", function () {
  it("trims, collapses spaces, and changes case in one or all columns", function () {
    const collapsed = applyTableOperation(table, { type: "collapseSpaces", target: 0 });
    expect(collapsed.changedCount).toBe(1);
    expect(collapsed.table.rows[0]?.cells[0]).toBe("Ada Lovelace");
    const titled = applyTableOperation(table, { type: "changeCase", target: 1, textCase: "title" });
    expect(titled.table.rows[0]?.cells[1]).toBe("London");
    expect(titled.changedCount).toBe(2);
  });

  it("removes empty rows and duplicate rows by all or key columns", function () {
    expect(applyTableOperation(table, { type: "removeEmptyRows" }).changedCount).toBe(1);
    const exact = applyTableOperation(table, { type: "removeDuplicates", keyColumnIds: [] });
    expect(exact.changedCount).toBe(1);
    const byName = applyTableOperation(table, { type: "removeDuplicates", keyColumnIds: [0] });
    expect(byName.changedCount).toBe(2);
    expect(
      cellsOf(byName.table).map(function first(cells) {
        return cells[0];
      }),
    ).toEqual(["  Ada  Lovelace ", "Bob", ""]);
  });

  it("renames, moves, and deletes columns", function () {
    const renamed = applyTableOperation(table, {
      type: "renameColumn",
      columnId: 2,
      name: "Total",
    }).table;
    const moved = applyTableOperation(renamed, {
      type: "moveColumn",
      columnId: 2,
      offset: -1,
    }).table;
    expect(namesOf(moved)).toEqual(["name", "Total", "city"]);
    expect(moved.rows[0]?.cells).toEqual(["  Ada  Lovelace ", "10", "london"]);
    const deleted = applyTableOperation(moved, { type: "deleteColumn", columnId: 1 }).table;
    expect(namesOf(deleted)).toEqual(["name", "Total"]);
  });

  it("splits a column into parts and merges columns back", function () {
    const source = createStudioTable([["full"], ["a-b-c"], ["d"]], true);
    const split = applyTableOperation(source, {
      type: "splitColumn",
      columnId: 0,
      delimiter: "-",
      parts: 2,
    });
    expect(namesOf(split.table)).toEqual(["full 1", "full 2"]);
    expect(cellsOf(split.table)).toEqual([
      ["a", "b-c"],
      ["d", ""],
    ]);
    const merged = applyTableOperation(split.table, {
      type: "mergeColumns",
      columnIds: split.table.columns.map(function selectId(column) {
        return column.id;
      }),
      separator: "+",
      name: "",
    });
    expect(namesOf(merged.table)).toEqual(["full 1 full 2"]);
    expect(cellsOf(merged.table)).toEqual([["a+b-c"], ["d"]]);
  });

  it("finds and replaces literally or by regular expression, and fills empty cells", function () {
    const literal = applyTableOperation(table, {
      type: "findReplace",
      target: "all",
      find: "paris",
      replace: "$1",
      matchCase: false,
      useRegex: false,
    });
    expect(literal.changedCount).toBe(3);
    expect(literal.table.rows[1]?.cells[1]).toBe("$1");
    const regex = applyTableOperation(table, {
      type: "findReplace",
      target: 2,
      find: "^(\\d)$",
      replace: "0$1",
      matchCase: true,
      useRegex: true,
    });
    expect(regex.table.rows[1]?.cells[2]).toBe("09");
    const filled = applyTableOperation(table, { type: "fillEmpty", target: "all", value: "n/a" });
    expect(filled.changedCount).toBe(3);
  });

  it("removes empty columns", function () {
    const source = createStudioTable(
      [
        ["a", "b"],
        ["1", " "],
        ["2", ""],
      ],
      true,
    );
    expect(namesOf(applyTableOperation(source, { type: "removeEmptyColumns" }).table)).toEqual([
      "a",
    ]);
  });
});

describe("getVisibleRows", function () {
  it("sorts numbers numerically and keeps empty cells last", function () {
    const sorted = getVisibleRows(table, {
      ...noView,
      sort: { columnId: 2, direction: "descending" },
    });
    expect(
      sorted.map(function amount(row) {
        return row.cells[2];
      }),
    ).toEqual(["100", "10", "9", "9", ""]);
  });

  it("filters by search and by column with contains, equals, or regex", function () {
    expect(getVisibleRows(table, { ...noView, search: "LOVE" })).toHaveLength(1);
    expect(
      getVisibleRows(table, {
        ...noView,
        columnFilter: { columnId: 1, mode: "equals", value: "paris" },
      }),
    ).toHaveLength(3);
    expect(
      getVisibleRows(table, {
        ...noView,
        columnFilter: { mode: "matchingRows", rowIds: new Set([0, 4]) },
      }),
    ).toHaveLength(2);
  });
});

describe("regular expression filters", function () {
  it("finds the rows whose chosen column matches, ignoring case", function () {
    const amountsRequest = {
      pattern: "^\\d{2,}$",
      rows: [
        { id: 0, cells: ["10"] },
        { id: 1, cells: ["9"] },
        { id: 2, cells: [""] },
        { id: 3, cells: ["100"] },
        { id: 4, cells: ["9"] },
      ],
    };
    expect(createPatternFilterRequest(table, 2, "^\\d{2,}$")).toEqual(amountsRequest);
    expect(findRowsMatchingPattern(amountsRequest)).toEqual([0, 3]);
    expect(findRowsMatchingPattern({ pattern: "^PARIS$", rows: table.rows })).toEqual([1, 3, 4]);
  });

  it("rejects invalid patterns before they reach a worker", function () {
    expect(createPatternFilterRequest(table, "all", "(")).toBeUndefined();
  });

  it("sends only regular expression replacements to a worker", function () {
    const replacement = {
      type: "findReplace",
      target: "all",
      find: "a+",
      replace: "",
      matchCase: false,
    } as const;
    expect(runsPattern({ ...replacement, useRegex: true })).toBe(true);
    expect(runsPattern({ ...replacement, useRegex: false })).toBe(false);
    expect(runsPattern({ type: "trim", target: "all" })).toBe(false);
  });
});
