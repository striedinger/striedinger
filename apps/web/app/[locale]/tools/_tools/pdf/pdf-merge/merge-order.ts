/** A page of one of the merged files: its position in the file list and its 1-based number. */
export interface MergedPageReference {
  fileIndex: number;
  pageNumber: number;
}

/** Appends every file's pages, file after file. */
export function concatenatePageLists(lists: readonly (readonly number[])[]): MergedPageReference[] {
  return lists.flatMap(function listFilePages(pages, fileIndex) {
    return pages.map(function toReference(pageNumber) {
      return { fileIndex, pageNumber };
    });
  });
}

/**
 * Takes one page from each file in turn: A1, B1, A2, B2… A file that runs out is skipped and
 * the others continue. `reverseSecond` reads the second file backwards, which puts the back
 * sides of a duplex scan, fed as a reversed stack, in order.
 */
export function interleavePageLists(
  lists: readonly (readonly number[])[],
  reverseSecond = false,
): MergedPageReference[] {
  const ordered = lists.map(function orderPages(pages, fileIndex) {
    return reverseSecond && fileIndex === 1 ? pages.toReversed() : pages;
  });
  const longest = Math.max(0, ...ordered.map(getLength));
  const result: MergedPageReference[] = [];
  for (let position = 0; position < longest; position += 1) {
    for (const [fileIndex, pages] of ordered.entries()) {
      const pageNumber = pages[position];
      if (pageNumber !== undefined) result.push({ fileIndex, pageNumber });
    }
  }
  return result;
}

function getLength(pages: readonly number[]) {
  return pages.length;
}
