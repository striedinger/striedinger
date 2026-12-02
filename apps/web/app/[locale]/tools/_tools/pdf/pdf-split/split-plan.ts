import { expandPageRange, parsePageRanges, type PageRangeParseResult } from "../shared/page-ranges";

/** One output file of a split: its pages, in order, and an optional name such as a bookmark title. */
export interface SplitPart {
  pages: number[];
  title?: string;
}

/** Splits into parts of `size` pages; the last part takes what is left. */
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

/** Makes one part per typed range, such as `1-3, 4-6, 7-`. */
export function splitByRanges(
  input: string,
  pageCount: number,
): { ok: true; parts: SplitPart[] } | Extract<PageRangeParseResult, { ok: false }> {
  const result = parsePageRanges(input, pageCount);
  if (!result.ok) return result;
  return {
    ok: true,
    parts: result.ranges.map(function toPart(range) {
      return { pages: expandPageRange(range) };
    }),
  };
}

/**
 * Starts a part at each bookmarked page. Pages before the first bookmark form their own part,
 * and bookmarks on the same page share one.
 */
export function splitAtStarts(
  pageCount: number,
  starts: ReadonlyArray<{ pageNumber: number; title: string }>,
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

/** What a page costs in bytes: its own content, and resources it may share with other pages. */
export interface PageWeight {
  contentBytes: number;
  /** Resource id → size in bytes, such as an image or an embedded font. */
  resources: ReadonlyMap<string, number>;
}

/** A part's estimated size: each page's content plus every resource it needs, counted once. */
const partOverheadBytes = 1_000;

/**
 * Packs consecutive pages into parts estimated to stay under `targetBytes`. Shared resources
 * count once per part, as each split file must carry them. A single page larger than the
 * target becomes a part of its own.
 */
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
