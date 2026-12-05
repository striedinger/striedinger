import type { JsonValue } from "../../../../json/types";

import { setOwnProperty } from "./own-property";

export type FlattenPathStyle = "bracket" | "dot";

/** Flattens nested objects and arrays into one object keyed by paths such as `a.b[0]`. */
export function flattenJson(
  value: JsonValue,
  pathStyle: FlattenPathStyle,
  delimiter: string,
): Record<string, JsonValue> {
  const flattened: Record<string, JsonValue> = {};
  function joinKey(prefix: string, key: string, isIndex: boolean) {
    if (isIndex && pathStyle === "bracket") return `${prefix}[${key}]`;
    return prefix === "" ? key : `${prefix}${delimiter}${key}`;
  }
  function visit(current: JsonValue, prefix: string) {
    const entries = Array.isArray(current)
      ? current.map(function toEntry(item, index): [string, JsonValue] {
          return [String(index), item];
        })
      : current !== null && typeof current === "object"
        ? Object.entries(current)
        : undefined;
    if (entries === undefined || entries.length === 0) {
      setOwnProperty(flattened, prefix, current);
      return;
    }
    for (const [key, child] of entries) visit(child, joinKey(prefix, key, Array.isArray(current)));
  }
  visit(value, "");
  return flattened;
}
