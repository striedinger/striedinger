import { applyPatch } from "diff";
import { describe, expect, it } from "vitest";

import type { DiffDisplayItem, DiffRequest, DiffRow, DiffSide } from "./diff-run";

import { collapseUnchangedRows, computeDiff, splitLines } from "./diff-run";

function request(
  original: string,
  modified: string,
  overrides: Partial<DiffRequest> = {},
): DiffRequest {
  return {
    granularity: "word",
    ignoreCase: false,
    ignoreWhitespace: false,
    modified,
    modifiedName: "modified.txt",
    original,
    originalName: "original.txt",
    ...overrides,
  };
}

function sideText(side: DiffSide | null) {
  return side ? `${side.number}:${side.segments.map((segment) => segment.text).join("")}` : "-";
}

function summarizeRows(rows: readonly DiffRow[]) {
  return rows.map((row) => `${row.kind} ${sideText(row.original)} | ${sideText(row.modified)}`);
}

function onlyRow(rows: readonly DiffRow[]) {
  const [row] = rows;
  if (!row) throw new Error("Expected a row");
  return row;
}

function describeItem(item: DiffDisplayItem) {
  return item.kind === "skip" ? `skip ${item.count}` : item.row.kind;
}

function changedText(side: DiffSide | null) {
  return (side?.segments ?? []).filter((segment) => segment.changed).map((segment) => segment.text);
}

describe("splitLines", () => {
  it("counts lines like a patch", () => {
    expect(splitLines("")).toStrictEqual([]);
    expect(splitLines("a\n")).toStrictEqual(["a"]);
    expect(splitLines("a\r\n\nb")).toStrictEqual(["a", "", "b"]);
  });
});

describe("computeDiff", () => {
  it("pairs changed lines and keeps line numbers on both sides", () => {
    const result = computeDiff(request("one\ntwo\nthree\n", "one\n2\nthree\nfour\n"));
    expect(summarizeRows(result.rows)).toStrictEqual([
      "equal 1:one | 1:one",
      "change 2:two | 2:2",
      "equal 3:three | 3:three",
      "change - | 4:four",
    ]);
    expect([result.added, result.removed, result.unchanged]).toStrictEqual([2, 1, 2]);
  });

  it("highlights changed words inside a changed line", () => {
    const row = onlyRow(computeDiff(request("the quick fox", "the slow fox")).rows);
    expect(changedText(row.original)).toStrictEqual(["quick"]);
    expect(changedText(row.modified)).toStrictEqual(["slow"]);
  });

  it("highlights changed characters", () => {
    const row = onlyRow(computeDiff(request("color", "colour", { granularity: "character" })).rows);
    expect(changedText(row.modified)).toStrictEqual(["u"]);
  });

  it("ignores case and whitespace when asked, showing each side's own text", () => {
    const result = computeDiff(
      request("Hello  World\n", "hello world\n", { ignoreCase: true, ignoreWhitespace: true }),
    );
    expect(result.identical).toBe(true);
    expect(summarizeRows(result.rows)).toStrictEqual(["equal 1:Hello  World | 1:hello world"]);
  });

  it("produces a patch that turns the original into the modified text", () => {
    const original = "alpha\nbeta\ngamma\n";
    const modified = "alpha\nBETA\ngamma\ndelta\n";
    expect(applyPatch(original, computeDiff(request(original, modified)).patch)).toBe(modified);
  });
});

describe("collapseUnchangedRows", () => {
  it("keeps context around changes and counts the hidden rows", () => {
    const original = Array.from({ length: 20 }, (_, index) => `line ${index}`).join("\n");
    const modified = original.replace("line 10", "changed");
    const items = collapseUnchangedRows(computeDiff(request(original, modified)).rows, 2);
    expect(items.map(describeItem)).toStrictEqual([
      "skip 8",
      "equal",
      "equal",
      "change",
      "equal",
      "equal",
      "skip 7",
    ]);
  });
});
