import type { JsonValue } from "../../../../json/types";
import type { JsonDifference, JsonPathSegment } from "./diff-json";

import { toPointer } from "./diff-json";

export type JsonLineMark = "added" | "changed" | "removed";

/** One line of a pretty-printed document, marked when it belongs to a difference. */
export interface JsonLine {
  depth: number;
  mark: JsonLineMark | undefined;
  text: string;
}

const maximumLines = 5_000;

/** The differences to highlight on one side of the side-by-side view, by JSON Pointer. */
export function getSideMarks(differences: readonly JsonDifference[], side: "after" | "before") {
  const marks = new Map<string, JsonLineMark>();
  for (const difference of differences) {
    if (difference.kind === "changed") {
      marks.set(toPointer(side === "before" ? difference.beforePath : difference.path), "changed");
    } else if ((difference.kind === "removed") === (side === "before")) {
      marks.set(toPointer(difference.path), difference.kind);
    }
  }
  return marks;
}

/** Pretty-prints a document line by line, marking the lines of every highlighted path. */
export function renderJsonLines(
  value: JsonValue,
  marks: ReadonlyMap<string, JsonLineMark>,
): { lines: JsonLine[]; truncated: boolean } {
  const lines: JsonLine[] = [];
  let truncated = false;

  function push(line: JsonLine) {
    if (lines.length >= maximumLines) {
      truncated = true;
      return false;
    }
    lines.push(line);
    return true;
  }

  function visit(
    current: JsonValue,
    path: JsonPathSegment[],
    depth: number,
    prefix: string,
    suffix: string,
    inheritedMark: JsonLineMark | undefined,
  ) {
    if (truncated) return;
    const mark = marks.get(toPointer(path)) ?? inheritedMark;
    const childMark = mark === "changed" ? undefined : mark;
    if (current !== null && typeof current === "object") {
      const isArray = Array.isArray(current);
      const entries: Array<[JsonPathSegment, JsonValue]> = isArray
        ? current.map(function toEntry(item, index): [JsonPathSegment, JsonValue] {
            return [index, item];
          })
        : Object.entries(current);
      const [open, close] = isArray ? ["[", "]"] : ["{", "}"];
      if (entries.length === 0) {
        push({ depth, mark, text: `${prefix}${open}${close}${suffix}` });
        return;
      }
      if (!push({ depth, mark, text: `${prefix}${open}` })) return;
      for (const [index, [key, child]] of entries.entries()) {
        visit(
          child,
          [...path, key],
          depth + 1,
          isArray ? "" : `${JSON.stringify(key)}: `,
          index < entries.length - 1 ? "," : "",
          childMark,
        );
      }
      push({ depth, mark: childMark ?? mark, text: `${close}${suffix}` });
      return;
    }
    push({ depth, mark, text: `${prefix}${JSON.stringify(current)}${suffix}` });
  }

  visit(value, [], 0, "", "", undefined);
  return { lines, truncated };
}
