import { expandPageRanges, parsePageRanges } from "../shared/page-ranges";

/**
 * Reads a page selection such as `1-3, 5, 8-` (an open end runs to the last page) into sorted,
 * unique zero-based page indexes. An empty selection means every page. Returns `undefined` when
 * the selection is malformed or names a page the document does not have.
 */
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
