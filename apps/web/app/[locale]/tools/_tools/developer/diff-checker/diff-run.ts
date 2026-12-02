import { createTwoFilesPatch, diffArrays, diffChars, diffWordsWithSpace } from "diff";

export type DiffGranularity = "character" | "line" | "word";

export interface DiffRequest {
  granularity: DiffGranularity;
  ignoreCase: boolean;
  ignoreWhitespace: boolean;
  modified: string;
  modifiedName: string;
  original: string;
  originalName: string;
}

export interface DiffSegment {
  changed: boolean;
  text: string;
}

export interface DiffSide {
  number: number;
  segments: DiffSegment[];
}

export type DiffRow =
  | { kind: "equal"; original: DiffSide; modified: DiffSide }
  | { kind: "change"; original: DiffSide | null; modified: DiffSide | null };

export interface DiffResult {
  /** Lines only in the modified text. */
  added: number;
  identical: boolean;
  /** A unified patch of the exact texts, whatever the comparison options. */
  patch: string;
  /** Lines only in the original text. */
  removed: number;
  rows: DiffRow[];
  unchanged: number;
}

const intraLineLimit = 2_000;

/** Splits text into lines the way a patch counts them: a final line break does not start a new line. */
export function splitLines(text: string) {
  if (text === "") return [];
  const lines = text.split("\n").map(function stripCarriageReturn(line) {
    return line.endsWith("\r") ? line.slice(0, -1) : line;
  });
  if (text.endsWith("\n")) lines.pop();
  return lines;
}

function comparisonKey(line: string, request: DiffRequest) {
  let key = request.ignoreWhitespace ? line.replaceAll(/\s+/g, "") : line;
  if (request.ignoreCase) key = key.toLowerCase();
  return key;
}

function wholeLine(text: string, changed: boolean): DiffSegment[] {
  return [{ changed, text }];
}

function diffLinePair(original: string, modified: string, granularity: DiffGranularity) {
  if (
    granularity === "line" ||
    original.length > intraLineLimit ||
    modified.length > intraLineLimit
  ) {
    return { original: wholeLine(original, true), modified: wholeLine(modified, true) };
  }
  const changes =
    granularity === "word" ? diffWordsWithSpace(original, modified) : diffChars(original, modified);
  const originalSegments: DiffSegment[] = [];
  const modifiedSegments: DiffSegment[] = [];
  for (const change of changes) {
    if (!change.added) originalSegments.push({ changed: change.removed, text: change.value });
    if (!change.removed) modifiedSegments.push({ changed: change.added, text: change.value });
  }
  return { original: originalSegments, modified: modifiedSegments };
}

/** Compares two texts line by line, pairing changed lines and highlighting what changed inside them. */
export function computeDiff(request: DiffRequest): DiffResult {
  const originalLines = splitLines(request.original);
  const modifiedLines = splitLines(request.modified);
  const changes = diffArrays(
    originalLines.map(function readKey(line) {
      return comparisonKey(line, request);
    }),
    modifiedLines.map(function readKey(line) {
      return comparisonKey(line, request);
    }),
  );

  const rows: DiffRow[] = [];
  let originalIndex = 0;
  let modifiedIndex = 0;
  let removedBlock: number[] = [];
  let added = 0;
  let removed = 0;
  let unchanged = 0;

  function flushRemoved(addedCount: number) {
    const pairs = Math.max(removedBlock.length, addedCount);
    for (let offset = 0; offset < pairs; offset += 1) {
      const originalLineIndex = removedBlock[offset];
      const modifiedLineIndex = offset < addedCount ? modifiedIndex + offset : undefined;
      const originalText =
        originalLineIndex === undefined ? undefined : originalLines[originalLineIndex];
      const modifiedText =
        modifiedLineIndex === undefined ? undefined : modifiedLines[modifiedLineIndex];
      const paired =
        originalText !== undefined && modifiedText !== undefined
          ? diffLinePair(originalText, modifiedText, request.granularity)
          : null;
      rows.push({
        kind: "change",
        original:
          originalLineIndex === undefined || originalText === undefined
            ? null
            : {
                number: originalLineIndex + 1,
                segments: paired?.original ?? wholeLine(originalText, true),
              },
        modified:
          modifiedLineIndex === undefined || modifiedText === undefined
            ? null
            : {
                number: modifiedLineIndex + 1,
                segments: paired?.modified ?? wholeLine(modifiedText, true),
              },
      });
    }
    modifiedIndex += addedCount;
    removedBlock = [];
  }

  for (const change of changes) {
    const count = change.value.length;
    if (change.removed) {
      for (let offset = 0; offset < count; offset += 1) removedBlock.push(originalIndex + offset);
      originalIndex += count;
      removed += count;
    } else if (change.added) {
      flushRemoved(count);
      added += count;
    } else {
      flushRemoved(0);
      for (let offset = 0; offset < count; offset += 1) {
        rows.push({
          kind: "equal",
          original: {
            number: originalIndex + offset + 1,
            segments: wholeLine(originalLines[originalIndex + offset] ?? "", false),
          },
          modified: {
            number: modifiedIndex + offset + 1,
            segments: wholeLine(modifiedLines[modifiedIndex + offset] ?? "", false),
          },
        });
      }
      originalIndex += count;
      modifiedIndex += count;
      unchanged += count;
    }
  }
  flushRemoved(0);

  return {
    added,
    identical: added === 0 && removed === 0,
    patch: createTwoFilesPatch(
      request.originalName,
      request.modifiedName,
      request.original,
      request.modified,
    ),
    removed,
    rows,
    unchanged,
  };
}

export type DiffDisplayItem =
  | { kind: "row"; row: DiffRow }
  | { kind: "skip"; count: number; firstIndex: number };

/** Hides runs of unchanged rows, keeping `context` rows around each change. */
export function collapseUnchangedRows(
  rows: readonly DiffRow[],
  context: number,
): DiffDisplayItem[] {
  const isNearChange = rows.map(function markNearChange() {
    return false;
  });
  for (const [index, row] of rows.entries()) {
    if (row.kind !== "change") continue;
    const first = Math.max(0, index - context);
    const last = Math.min(rows.length - 1, index + context);
    for (let near = first; near <= last; near += 1) isNearChange[near] = true;
  }
  const items: DiffDisplayItem[] = [];
  let skipped = 0;
  for (const [index, row] of rows.entries()) {
    if (isNearChange[index]) {
      if (skipped > 0) items.push({ kind: "skip", count: skipped, firstIndex: index - skipped });
      skipped = 0;
      items.push({ kind: "row", row });
    } else skipped += 1;
  }
  if (skipped > 0) items.push({ kind: "skip", count: skipped, firstIndex: rows.length - skipped });
  return items;
}
