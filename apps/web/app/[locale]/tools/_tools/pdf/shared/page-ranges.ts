export interface PageRange {
  readonly from: number;
  readonly to: number;
}

export type PageRangeError =
  | { readonly kind: "empty" }
  | { readonly kind: "invalid"; readonly token: string }
  | { readonly kind: "out-of-range"; readonly token: string };

export type PageRangeParseResult =
  | { readonly ok: true; readonly ranges: readonly PageRange[] }
  | { readonly ok: false; readonly error: PageRangeError };

const rangePattern = /^(\d*)\s*[-–—]\s*(\d*)$/u;

export function parsePageRanges(input: string, pageCount: number): PageRangeParseResult {
  const tokens = input
    .split(/[,;]/u)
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
  if (/^\d+$/u.test(token)) {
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

export function expandPageRanges(ranges: readonly PageRange[]): number[] {
  return ranges.flatMap(function flatMapExpandPageRange(entryValue) {
    return expandPageRange(entryValue);
  });
}

export function expandPageRange({ from, to }: PageRange): number[] {
  const step = from <= to ? 1 : -1;
  return Array.from({ length: Math.abs(to - from) + 1 }, function pageAt(_, index) {
    return from + index * step;
  });
}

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
