import { expandPageRanges, parsePageRanges, type PageRangeError } from "../shared/page-ranges";

/** A page in the organized document: a page of a source PDF, or a blank page. */
export interface OrganizerPage {
  id: string;
  /** Clockwise degrees added to the page's own rotation. */
  rotation: number;
  source:
    | { kind: "pdf"; documentId: string; pageNumber: number }
    | { kind: "blank"; height: number; width: number };
}

export type CreateId = () => string;

function inSet(ids: ReadonlySet<string>) {
  return function isSelected(page: OrganizerPage) {
    return ids.has(page.id);
  };
}

/** Turns the chosen pages by a multiple of 90 degrees. */
export function rotatePages(
  pages: readonly OrganizerPage[],
  ids: ReadonlySet<string>,
  degrees: number,
): OrganizerPage[] {
  return pages.map(function rotatePage(page) {
    return ids.has(page.id)
      ? { ...page, rotation: (((page.rotation + degrees) % 360) + 360) % 360 }
      : page;
  });
}

/** Removes the chosen pages. */
export function deletePages(
  pages: readonly OrganizerPage[],
  ids: ReadonlySet<string>,
): OrganizerPage[] {
  return pages.filter(function keepPage(page) {
    return !ids.has(page.id);
  });
}

/** Inserts a copy right after each chosen page and returns the copies' ids too. */
export function duplicatePages(
  pages: readonly OrganizerPage[],
  ids: ReadonlySet<string>,
  createId: CreateId,
) {
  const copies = new Set<string>();
  const result = pages.flatMap(function duplicatePage(page) {
    if (!ids.has(page.id)) return [page];
    const copy = { ...page, id: createId() };
    copies.add(copy.id);
    return [page, copy];
  });
  return { copies, pages: result };
}

/**
 * Moves the chosen pages, keeping their order, so they start where the page at `targetIndex`
 * of the current list was; `pages.length` moves them to the end.
 */
export function movePages(
  pages: readonly OrganizerPage[],
  ids: ReadonlySet<string>,
  targetIndex: number,
): OrganizerPage[] {
  const moving = pages.filter(inSet(ids));
  if (moving.length === 0) return [...pages];
  const movingBefore = pages.slice(0, targetIndex).filter(inSet(ids)).length;
  const remaining = deletePages(pages, ids);
  const insertAt = Math.max(0, Math.min(remaining.length, targetIndex - movingBefore));
  return [...remaining.slice(0, insertAt), ...moving, ...remaining.slice(insertAt)];
}

/** Moves the chosen pages one place earlier (-1) or later (1), as a block. */
export function shiftPages(
  pages: readonly OrganizerPage[],
  ids: ReadonlySet<string>,
  direction: -1 | 1,
): OrganizerPage[] {
  const indexes = pages.flatMap(function selectedIndex(page, index) {
    return ids.has(page.id) ? [index] : [];
  });
  const first = indexes[0];
  const last = indexes.at(-1);
  if (first === undefined || last === undefined) return [...pages];
  if (direction === -1) return first === 0 ? [...pages] : movePages(pages, ids, first - 1);
  return last === pages.length - 1 ? [...pages] : movePages(pages, ids, last + 2);
}

/** Reverses the chosen pages in their places, or every page when none are chosen. */
export function reversePages(
  pages: readonly OrganizerPage[],
  ids: ReadonlySet<string>,
): OrganizerPage[] {
  if (ids.size === 0) return pages.toReversed();
  const reversed = pages.filter(inSet(ids)).toReversed();
  let next = 0;
  return pages.map(function placeReversed(page) {
    if (!ids.has(page.id)) return page;
    const replacement = reversed[next] ?? page;
    next += 1;
    return replacement;
  });
}

/** Lists the ids between two pages, inclusive, for a shift-click selection. */
export function getRangeIds(
  pages: readonly OrganizerPage[],
  anchorId: string,
  id: string,
): Set<string> {
  const anchorIndex = pages.findIndex(function isAnchor(page) {
    return page.id === anchorId;
  });
  const index = pages.findIndex(function isTarget(page) {
    return page.id === id;
  });
  if (anchorIndex === -1 || index === -1) return new Set([id]);
  const [start, end] = anchorIndex <= index ? [anchorIndex, index] : [index, anchorIndex];
  return new Set(
    pages.slice(start, end + 1).map(function getId(page) {
      return page.id;
    }),
  );
}

/** Chooses the pages at odd (1, 3, 5…) or even positions. */
export function getParityIds(pages: readonly OrganizerPage[], parity: "odd" | "even") {
  return new Set(
    pages.flatMap(function matchParity(page, index) {
      return (index % 2 === 0) === (parity === "odd") ? [page.id] : [];
    }),
  );
}

/** Chooses pages by position with a range string such as `1-3, 8-`. */
export function getRangeStringIds(
  pages: readonly OrganizerPage[],
  input: string,
): { ok: true; ids: Set<string> } | { ok: false; error: PageRangeError } {
  const result = parsePageRanges(input, pages.length);
  if (!result.ok) return result;
  return {
    ok: true,
    ids: new Set(
      expandPageRanges(result.ranges).flatMap(function getId(pageNumber) {
        const page = pages[pageNumber - 1];
        return page ? [page.id] : [];
      }),
    ),
  };
}

/** Ink below this share of a page's pixels counts as blank: specks, scanner dust, page numbers. */
export const blankInkRatio = 0.002;

/**
 * The share of pixels in RGBA data that are not near white, used to find blank pages.
 * Transparent pixels count as white paper.
 */
export function measureInkRatio(pixels: Uint8ClampedArray, whiteThreshold = 230) {
  const pixelCount = pixels.length / 4;
  if (pixelCount === 0) return 0;
  let inkPixels = 0;
  for (let offset = 0; offset < pixels.length; offset += 4) {
    const alpha = pixels[offset + 3] ?? 0;
    if (alpha < 16) continue;
    const red = pixels[offset] ?? 255;
    const green = pixels[offset + 1] ?? 255;
    const blue = pixels[offset + 2] ?? 255;
    if (Math.min(red, green, blue) < whiteThreshold) inkPixels += 1;
  }
  return inkPixels / pixelCount;
}
