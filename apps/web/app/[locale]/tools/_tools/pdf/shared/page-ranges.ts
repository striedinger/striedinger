/** A run of 1-based page numbers from `from` to `to`, inclusive. `from > to` counts down. */
export interface PageRange {
  from: number;
  to: number;
}

/** Why a page range string could not be read, with the part of it that failed. */
export type PageRangeError =
  | { kind: "empty" }
  | { kind: "invalid"; token: string }
  | { kind: "out-of-range"; token: string };

export type PageRangeParseResult =
  | { ok: true; ranges: PageRange[] }
  | { ok: false; error: PageRangeError };

const rangePattern = /^(\d*)\s*[-–—]\s*(\d*)$/;

/**
 * Reads page ranges such as `1-3, 5, 8-` for a document with `pageCount` pages. Parts are
 * separated by commas or semicolons; `8-` runs to the last page, `-3` starts at the first,
 * and `5-3` counts down. Ranges keep their order and may repeat pages.
 */
export function parsePageRanges(input: string, pageCount: number): PageRangeParseResult {
  const tokens = input
    .split(/[,;]/)
    .map(function trimToken(token) {
      return token.trim();
    })
    .filter(Boolean);
  if (tokens.length === 0) return { ok: false, error: { kind: "empty" } };

  const ranges: PageRange[] = [];
  for (const token of tokens) {
    const range = parseRangeToken(token, pageCount);
    if (!range) return { ok: false, error: { kind: "invalid", token } };
    if (range.from < 1 || range.to < 1 || range.from > pageCount || range.to > pageCount) {
      return { ok: false, error: { kind: "out-of-range", token } };
    }
    ranges.push(range);
  }
  return { ok: true, ranges };
}

function parseRangeToken(token: string, pageCount: number): PageRange | undefined {
  if (/^\d+$/.test(token)) {
    const page = Number(token);
    return { from: page, to: page };
  }
  const match = rangePattern.exec(token);
  if (!match) return undefined;
  const [, start = "", end = ""] = match;
  if (start === "" && end === "") return undefined;
  return {
    from: start === "" ? 1 : Number(start),
    to: end === "" ? pageCount : Number(end),
  };
}

/** Lists every page number the ranges cover, in order. */
export function expandPageRanges(ranges: readonly PageRange[]): number[] {
  return ranges.flatMap(expandPageRange);
}

/** Lists the page numbers of one range, in its direction. */
export function expandPageRange({ from, to }: PageRange): number[] {
  const step = from <= to ? 1 : -1;
  return Array.from({ length: Math.abs(to - from) + 1 }, function pageAt(_, index) {
    return from + index * step;
  });
}

/** Writes page numbers compactly, such as `[1, 2, 3, 5]` → `1-3, 5`. */
export function formatPageRanges(pages: readonly number[]): string {
  const parts: string[] = [];
  let runStart: number | undefined;
  let previous: number | undefined;
  for (const page of [...pages, Number.NaN]) {
    if (previous !== undefined && page === previous + 1) {
      previous = page;
      continue;
    }
    if (runStart !== undefined && previous !== undefined) {
      parts.push(runStart === previous ? String(runStart) : `${runStart}-${previous}`);
    }
    runStart = Number.isNaN(page) ? undefined : page;
    previous = runStart;
  }
  return parts.join(", ");
}
