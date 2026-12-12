export interface MergedPageReference {
  readonly fileIndex: number;
  readonly pageNumber: number;
}

export function concatenatePageLists(lists: readonly (readonly number[])[]): MergedPageReference[] {
  return lists.flatMap(function listFilePages(pages, fileIndex) {
    return pages.map(function toReference(pageNumber) {
      return { fileIndex, pageNumber };
    });
  });
}

export function interleavePageLists(
  lists: readonly (readonly number[])[],
  reverseSecond = false,
): MergedPageReference[] {
  const ordered = lists.map(function orderPages(pages, fileIndex) {
    return reverseSecond && fileIndex === 1 ? pages.toReversed() : pages;
  });
  const longest = Math.max(
    0,
    ...ordered.map(function mapGetLength(entryValue) {
      return getLength(entryValue);
    }),
  );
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
