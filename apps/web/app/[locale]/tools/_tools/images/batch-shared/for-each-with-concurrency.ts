/**
 * Runs `task` for every item, starting them in order and keeping at most `limit` running at
 * once, so a large batch never decodes every file at the same time. Resolves when all settle;
 * each task handles its own errors.
 */
export async function forEachWithConcurrency<Item>(
  items: readonly Item[],
  limit: number,
  task: (item: Item) => Promise<void>,
) {
  let nextIndex = 0;

  async function work(): Promise<void> {
    if (nextIndex >= items.length) return;
    const item = items[nextIndex] as Item;
    nextIndex += 1;
    try {
      await task(item);
    } catch {}
    return work();
  }

  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, work));
}
