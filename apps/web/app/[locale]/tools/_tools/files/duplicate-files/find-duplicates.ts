import { processBatch, range } from "../../../../../../lib/batch";
import { itemAt } from "../../../../../../lib/values";
interface DuplicateSearchOptions<Item> {
  readonly hash: (blob: Blob) => Promise<string>;
  readonly includeEmpty: boolean;
  readonly isCancelled?: () => boolean;
  readonly onProgress?: (processedBytes: number, totalBytes: number) => void;
  readonly toBlob: (item: Item) => Blob;
}

export interface DuplicateGroup<Item> {
  readonly hash: string;
  readonly items: readonly Item[];
  readonly size: number;
}

const prefixLength = 65_536;

export async function findDuplicateGroups<Item>(
  items: readonly Item[],
  {
    hash,
    includeEmpty,
    isCancelled = returnFalse,
    onProgress,
    toBlob,
  }: DuplicateSearchOptions<Item>,
): Promise<DuplicateGroup<Item>[]> {
  const bySize = groupBy(items, function sizeOf(item) {
    return String(toBlob(item).size);
  });
  const sizeGroups = [...bySize.values()].filter(function isCandidate<InputGroup extends Item>(
    group: readonly Readonly<InputGroup>[],
  ) {
    return group.length > 1 && (includeEmpty || toBlob(itemAt(group, 0)).size > 0);
  });
  const totalBytes = sizeGroups.reduce(function addGroup<InputGroup extends Item>(
    sum: number,
    group: readonly Readonly<InputGroup>[],
  ) {
    return sum + group.length * toBlob(itemAt(group, 0)).size;
  }, 0);
  let processedBytes = 0;
  const groups: DuplicateGroup<Item>[] = [];

  for await (const sizeGroup of processBatch(sizeGroups)) {
    const size = toBlob(itemAt(sizeGroup, 0)).size;
    const prefixHashes = new Map<Item, string>();
    for await (const item of processBatch(sizeGroup)) {
      if (isCancelled()) return groups;

      prefixHashes.set(item, await hash(toBlob(item).slice(0, prefixLength)));
      if (size <= prefixLength) {
        processedBytes += size;
        onProgress?.(processedBytes, totalBytes);
      }
    }
    const byPrefix = groupBy(sizeGroup, function prefixOf(item) {
      return prefixHashes.get(item) ?? "";
    });
    for await (const [prefixHash, prefixGroup] of processBatch(byPrefix)) {
      if (prefixGroup.length < 2) {
        if (size > prefixLength) processedBytes += size * prefixGroup.length;
        continue;
      }
      if (size <= prefixLength) {
        groups.push({ hash: prefixHash, items: prefixGroup, size });
        continue;
      }
      const fullHashes = new Map<Item, string>();
      for await (const item of processBatch(prefixGroup)) {
        if (isCancelled()) return groups;

        fullHashes.set(item, await hash(toBlob(item)));
        processedBytes += size;
        onProgress?.(processedBytes, totalBytes);
      }
      const byFullHash = groupBy(prefixGroup, function fullHashOf(item) {
        return fullHashes.get(item) ?? "";
      });
      for (const [fullHash, fullGroup] of byFullHash) {
        if (fullGroup.length > 1) groups.push({ hash: fullHash, items: fullGroup, size });
      }
    }
    onProgress?.(processedBytes, totalBytes);
  }
  return groups.toSorted(function byWastedSpace(left, right) {
    return wastedBytes(right) - wastedBytes(left);
  });
}

export function wastedBytes(group: { readonly items: readonly unknown[]; readonly size: number }) {
  return group.size * (group.items.length - 1);
}

function groupBy<Item>(items: readonly Item[], keyOf: (item: Item) => string) {
  const groups = new Map<string, Item[]>();
  for (const item of items) {
    const key = keyOf(item);
    const group = groups.get(key);
    if (group) group.push(item);
    else groups.set(key, [item]);
  }
  return groups;
}

function returnFalse() {
  return false;
}

function findFirstDifference(left: Readonly<Uint8Array>, right: Readonly<Uint8Array>) {
  const length = Math.min(left.length, right.length);
  for (let index = 0; index < length; index += 1) {
    if (left[index] !== right[index]) return index;
  }
  return -1;
}

const compareChunkLength = 4 * 1024 * 1024;

export async function compareBlobs(left: Blob, right: Blob): Promise<number | null> {
  const length = Math.min(left.size, right.size);
  for await (const start of processBatch(range(0, length, compareChunkLength))) {
    const end = Math.min(length, start + compareChunkLength);

    const [leftChunk, rightChunk] = await Promise.all([
      left.slice(start, end).arrayBuffer(),
      right.slice(start, end).arrayBuffer(),
    ]);
    const index = findFirstDifference(new Uint8Array(leftChunk), new Uint8Array(rightChunk));
    if (index !== -1) return start + index;
  }
  return left.size === right.size ? null : length;
}

export async function hashBlob(
  blob: Blob,
  hasher: {
    readonly init: () => unknown;
    readonly update: (data: Readonly<Uint8Array>) => unknown;
    readonly digest: (format: "hex") => string;
  },
  isCancelled: () => boolean = returnFalse,
) {
  hasher.init();
  function checkCancellation() {
    if (isCancelled()) throw new DOMException("Hashing was cancelled.", "AbortError");
  }
  checkCancellation();
  for await (const value of blob.stream()) {
    checkCancellation();
    hasher.update(value);
  }
  return hasher.digest("hex");
}
