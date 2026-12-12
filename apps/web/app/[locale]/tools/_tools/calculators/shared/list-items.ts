export function nextItemId(items: readonly { id: number }[]) {
  return (
    items.reduce(function findHighestId(highest, item) {
      return Math.max(highest, item.id);
    }, 0) + 1
  );
}
