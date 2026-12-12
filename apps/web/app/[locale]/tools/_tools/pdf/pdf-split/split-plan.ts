import { expandPageRange, parsePageRanges, type PageRangeParseResult } from "../shared/page-ranges";

export interface SplitPart {
  readonly pages: readonly number[];
  readonly title?: string;
}

export function splitEvery(pageCount: number, size: number): SplitPart[] {
  const step = Math.max(1, Math.floor(size));
  const parts: SplitPart[] = [];
  for (let start = 1; start <= pageCount; start += step) {
    parts.push({
      pages: expandPageRange({ from: start, to: Math.min(pageCount, start + step - 1) }),
    });
  }
  return parts;
}

export function splitByRanges(
  input: string,
  pageCount: number,
):
  | { readonly ok: true; readonly parts: readonly SplitPart[] }
  | Extract<PageRangeParseResult, { readonly ok: false }> {
  const result = parsePageRanges(input, pageCount);
  if (!result.ok) return result;
  return {
    ok: true,
    parts: result.ranges.map(function toPart(range) {
      return { pages: expandPageRange(range) };
    }),
  };
}

export function splitAtStarts(
  pageCount: number,
  starts: ReadonlyArray<{ readonly pageNumber: number; readonly title: string }>,
): SplitPart[] {
  const sorted = starts
    .filter(function isInDocument(start) {
      return start.pageNumber >= 1 && start.pageNumber <= pageCount;
    })
    .toSorted(function byPage(first, second) {
      return first.pageNumber - second.pageNumber;
    });
  const unique = sorted.filter(function isFirstOnPage(start, index) {
    return index === 0 || sorted[index - 1]?.pageNumber !== start.pageNumber;
  });
  const parts: SplitPart[] = [];
  const firstStart = unique[0]?.pageNumber ?? pageCount + 1;
  if (firstStart > 1)
    parts.push({ pages: expandPageRange({ from: 1, to: Math.min(pageCount, firstStart - 1) }) });
  for (const [index, start] of unique.entries()) {
    const end = (unique[index + 1]?.pageNumber ?? pageCount + 1) - 1;
    parts.push({ pages: expandPageRange({ from: start.pageNumber, to: end }), title: start.title });
  }
  return parts;
}

export interface PageWeight {
  readonly contentBytes: number;
  readonly resources: ReadonlyMap<string, number>;
}

const partOverheadBytes = 1_000;

export function splitBySize(weights: readonly PageWeight[], targetBytes: number): SplitPart[] {
  const parts: SplitPart[] = [];
  let pages: number[] = [];
  let resources = new Set<string>();
  let size = partOverheadBytes;
  for (const [index, weight] of weights.entries()) {
    let added = weight.contentBytes;
    for (const [id, bytes] of weight.resources) if (!resources.has(id)) added += bytes;
    if (pages.length > 0 && size + added > targetBytes) {
      parts.push({ pages });
      pages = [];
      resources = new Set();
      size = partOverheadBytes;
      added = weight.contentBytes;
      for (const [, bytes] of weight.resources) added += bytes;
    }
    pages.push(index + 1);
    for (const id of weight.resources.keys()) resources.add(id);
    size += added;
  }
  if (pages.length > 0) parts.push({ pages });
  return parts;
}
