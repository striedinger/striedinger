import type { JsonValue } from "./types";
export function parseJsonValue(text: string): JsonValue {
  const value: unknown = JSON.parse(text);
  if (
    value === null ||
    typeof value === "string" ||
    typeof value === "number" ||
    typeof value === "boolean" ||
    isJsonContainer(value)
  )
    return value;
  throw new SyntaxError("Invalid JSON value");
}
function isJsonContainer(parsed: unknown): parsed is JsonValue[] | Record<string, JsonValue> {
  return typeof parsed === "object" && parsed !== null;
}
