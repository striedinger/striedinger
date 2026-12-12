import type { JsonValue } from "../../../../json/types";
import type { JsonDifference, JsonPathSegment } from "./diff-json";

import { isJsonArray } from "../../../../json/types";
import { toPointer } from "./diff-json";

export type JsonLineMark = "added" | "changed" | "removed";

export interface JsonLine {
  readonly depth: number;
  readonly mark: JsonLineMark | undefined;
  readonly text: string;
}

const maximumLines = 5_000;

export function getSideMarks(
  differences: readonly Readonly<JsonDifference>[],
  side: "after" | "before",
) {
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

export function renderJsonLines(
  value: Readonly<JsonValue>,
  marks: ReadonlyMap<string, JsonLineMark>,
): { readonly lines: readonly JsonLine[]; readonly truncated: boolean } {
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
    current: Readonly<JsonValue>,
    path: readonly JsonPathSegment[],
    depth: number,
    prefix: string,
    suffix: string,
    inheritedMark?: JsonLineMark,
  ) {
    if (truncated) return;
    const mark = marks.get(toPointer(path)) ?? inheritedMark;
    const childMark = mark === "changed" ? undefined : mark;
    if (current !== null && typeof current === "object") {
      const isArray = isJsonArray(current);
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

  visit(value, [], 0, "", "");
  return { lines, truncated };
}
