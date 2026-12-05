export type InClauseQuoting = "auto" | "double" | "none" | "single";

export interface InClauseOptions {
  /** Lines of `column IN (...)` joined with `OR` when set; bare `IN (...)` lists otherwise. */
  column: string;
  /** Values per list, such as Oracle's limit of 1000; `0` keeps one list. */
  chunkSize: number;
  dedupe: boolean;
  quoting: InClauseQuoting;
}

const numberPattern = /^[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i;

/** Splits pasted values on line breaks, commas, semicolons, and tabs, dropping surrounding quotes. */
export function splitInClauseValues(text: string) {
  return text
    .split(/[\n\r\t,;]+/)
    .map(function trimValue(value) {
      const trimmed = value.trim();
      const quoted = /^(["'`])(.*)\1$/.exec(trimmed);
      return quoted ? (quoted[2] ?? "") : trimmed;
    })
    .filter(function isPresent(value) {
      return value !== "";
    });
}

function quoteValue(value: string, quoting: Exclude<InClauseQuoting, "auto">) {
  if (quoting === "none") return value;
  const quote = quoting === "single" ? "'" : '"';
  return `${quote}${value.replaceAll(quote, quote + quote)}${quote}`;
}

/** Builds SQL `IN` lists from pasted values, quoting text and leaving numbers bare in automatic mode. */
export function buildInClause(text: string, options: InClauseOptions) {
  const values = splitInClauseValues(text);
  const unique = options.dedupe ? [...new Set(values)] : values;
  const quoting =
    options.quoting === "auto"
      ? unique.every(function isNumber(value) {
          return numberPattern.test(value);
        })
        ? "none"
        : "single"
      : options.quoting;
  const quoted = unique.map(function quote(value) {
    return quoteValue(value, quoting);
  });
  const size = options.chunkSize > 0 ? options.chunkSize : Math.max(quoted.length, 1);
  const lists: string[] = [];
  for (let start = 0; start < quoted.length; start += size) {
    lists.push(`IN (${quoted.slice(start, start + size).join(", ")})`);
  }
  const column = options.column.trim();
  if (!column) return { count: unique.length, sql: lists.join("\n") };
  const clauses = lists.map(function prefixColumn(list) {
    return `${column} ${list}`;
  });
  return {
    count: unique.length,
    sql: clauses.length > 1 ? `(${clauses.join("\n  OR ")})` : (clauses[0] ?? ""),
  };
}
