/** A cell value after type inference, as JSON represents it. */
export type InferredCell = boolean | null | number | string;

export type CellKind = "boolean" | "date" | "empty" | "integer" | "number" | "string";

const numberPattern = /^-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?$/;
const datePattern =
  /^\d{4}-\d{2}-\d{2}(?:[T ]\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:?\d{2})?)?$/;

/** Reads an ISO 8601 date or date-time, returning its time in milliseconds or `NaN`. */
export function parseIsoDate(text: string) {
  const trimmed = text.trim();
  return datePattern.test(trimmed) ? Date.parse(trimmed) : Number.NaN;
}

/** Classifies one cell, so a column's type can be inferred from its cells. */
export function classifyCell(text: string): CellKind {
  const trimmed = text.trim();
  if (trimmed === "") return "empty";
  if (numberPattern.test(trimmed)) return /[.eE]/.test(trimmed) ? "number" : "integer";
  if (/^(?:true|false)$/i.test(trimmed)) return "boolean";
  if (!Number.isNaN(parseIsoDate(trimmed))) return "date";
  return "string";
}

/** Converts text to a number, boolean, or null when it clearly reads as one. */
export function inferCellValue(text: string): InferredCell {
  const trimmed = text.trim();
  if (trimmed === "" || trimmed === "null" || trimmed === "NULL") return null;
  if (numberPattern.test(trimmed)) {
    const value = Number(trimmed);
    if (Number.isFinite(value) && (Number.isSafeInteger(value) || /[.eE]/.test(trimmed))) {
      return value;
    }
    return text;
  }
  if (/^true$/i.test(trimmed)) return true;
  if (/^false$/i.test(trimmed)) return false;
  return text;
}

/** The narrowest kind that fits every non-empty cell of a column. */
export function inferColumnKind(kinds: Iterable<CellKind>): CellKind {
  const seen = new Set<CellKind>(kinds);
  seen.delete("empty");
  if (seen.size === 0) return "empty";
  if (seen.size === 1) return seen.values().next().value ?? "string";
  if (seen.size === 2 && seen.has("integer") && seen.has("number")) return "number";
  return "string";
}
