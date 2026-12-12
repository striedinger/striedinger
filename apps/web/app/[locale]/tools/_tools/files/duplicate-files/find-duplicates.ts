interface DuplicateSearchOptions<Item> {
  hash: (blob: Blob) => Promise<string>;
  includeEmpty: boolean;
  isCancelled?: () => boolean;
  onProgress?: (processedBytes: number, totalBytes: number) => void;
  toBlob: (item: Item) => Blob;
}

export interface DuplicateGroup<Item> {
  hash: string;
  items: Item[];
  size: number;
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
  const sizeGroups = [...bySize.values()].filter(function isCandidate(group) {
    return group.length > 1 && (includeEmpty || toBlob(group[0] as Item).size > 0);
  });
  const totalBytes = sizeGroups.reduce(function addGroup(sum, group) {
    return sum + group.length * toBlob(group[0] as Item).size;
  }, 0);
  let processedBytes = 0;
  const groups: DuplicateGroup<Item>[] = [];

  for (const sizeGroup of sizeGroups) {
    const size = toBlob(sizeGroup[0] as Item).size;
    const prefixHashes = new Map<Item, string>();
    for (const item of sizeGroup) {
      if (isCancelled()) return groups;
      // oxlint-disable-next-line no-await-in-loop
      prefixHashes.set(item, await hash(toBlob(item).slice(0, prefixLength)));
      if (size <= prefixLength) {
        processedBytes += size;
        onProgress?.(processedBytes, totalBytes);
      }
    }
    const byPrefix = groupBy(sizeGroup, function prefixOf(item) {
      return prefixHashes.get(item) ?? "";
    });
    for (const [prefixHash, prefixGroup] of byPrefix) {
      if (prefixGroup.length < 2) {
        if (size > prefixLength) processedBytes += size * prefixGroup.length;
        continue;
      }
      if (size <= prefixLength) {
        groups.push({ hash: prefixHash, items: prefixGroup, size });
        continue;
      }
      const fullHashes = new Map<Item, string>();
      for (const item of prefixGroup) {
        if (isCancelled()) return groups;
        // oxlint-disable-next-line no-await-in-loop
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

export function wastedBytes(group: { items: readonly unknown[]; size: number }) {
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

function findFirstDifference(left: Uint8Array, right: Uint8Array) {
  const length = Math.min(left.length, right.length);
  for (let index = 0; index < length; index += 1) {
    if (left[index] !== right[index]) return index;
  }
  return -1;
}

const compareChunkLength = 4 * 1024 * 1024;

export async function compareBlobs(left: Blob, right: Blob): Promise<number | null> {
  const length = Math.min(left.size, right.size);
  for (let start = 0; start < length; start += compareChunkLength) {
    const end = Math.min(length, start + compareChunkLength);
    // oxlint-disable-next-line no-await-in-loop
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
    init: () => unknown;
    update: (data: Uint8Array) => unknown;
    digest: (format: "hex") => string;
  },
  isCancelled: () => boolean = returnFalse,
) {
  hasher.init();
  const reader = blob.stream().getReader();
  for (;;) {
    if (isCancelled()) {
      void reader.cancel();
      throw new DOMException("Hashing was cancelled.", "AbortError");
    }
    // oxlint-disable-next-line no-await-in-loop
    const { done, value } = await reader.read();
    if (done) break;
    hasher.update(value);
  }
  return hasher.digest("hex");
}
