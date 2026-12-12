import { itemAt } from "../../../../../../lib/values";
export async function forEachWithConcurrency<Item>(
  items: readonly Item[],
  limit: number,
  task: (item: Item) => Promise<void>,
) {
  let nextIndex = 0;

  async function work(): Promise<void> {
    if (nextIndex >= items.length) return;
    const item = itemAt(items, nextIndex);
    nextIndex += 1;
    try {
      await task(item);
    } catch {}
    return work();
  }

  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, work));
}
