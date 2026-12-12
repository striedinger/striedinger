import { expandPageRanges, parsePageRanges, type PageRangeError } from "../shared/page-ranges";

export interface OrganizerPage {
  readonly id: string;
  readonly rotation: number;
  readonly source:
    | { readonly kind: "pdf"; readonly documentId: string; readonly pageNumber: number }
    | { readonly kind: "blank"; readonly height: number; readonly width: number };
}

export type CreateId = () => string;

function inSet(ids: ReadonlySet<string>) {
  return function isSelected(page: OrganizerPage) {
    return ids.has(page.id);
  };
}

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

export function deletePages(
  pages: readonly OrganizerPage[],
  ids: ReadonlySet<string>,
): OrganizerPage[] {
  return pages.filter(function keepPage(page) {
    return !ids.has(page.id);
  });
}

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

export function getParityIds(pages: readonly OrganizerPage[], parity: "odd" | "even") {
  return new Set(
    pages.flatMap(function matchParity(page, index) {
      return (index % 2 === 0) === (parity === "odd") ? [page.id] : [];
    }),
  );
}

export function getRangeStringIds(
  pages: readonly OrganizerPage[],
  input: string,
):
  | { readonly ok: true; readonly ids: Set<string> }
  | { readonly ok: false; readonly error: PageRangeError } {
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

export const blankInkRatio = 0.002;

export function measureInkRatio(pixels: Readonly<Uint8ClampedArray>, whiteThreshold = 230) {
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
