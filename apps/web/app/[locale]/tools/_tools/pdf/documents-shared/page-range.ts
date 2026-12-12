import { expandPageRanges, parsePageRanges } from "../shared/page-ranges";

export function parsePageRange(selection: string, pageCount: number): number[] | undefined {
  if (!selection.trim()) {
    return Array.from({ length: pageCount }, function createIndex(_, index) {
      return index;
    });
  }
  const result = parsePageRanges(selection, pageCount);
  if (!result.ok) return undefined;
  const indexes = new Set(
    expandPageRanges(result.ranges).map(function toIndex(page) {
      return page - 1;
    }),
  );
  return [...indexes].toSorted(function compareIndexes(left, right) {
    return left - right;
  });
}
