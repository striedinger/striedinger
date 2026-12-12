import { itemAt } from "../../../../../../lib/values";
export type RandomSource = (count: number) => Uint32Array;

function cryptoRandomSource(count: number) {
  return crypto.getRandomValues(new Uint32Array(count));
}

const twoTo32 = 4_294_967_296;

export function randomBelow(bound: number, random: RandomSource = cryptoRandomSource): number {
  if (!Number.isSafeInteger(bound) || bound < 1) throw new RangeError("Invalid bound");
  if (bound === 1) return 0;
  if (bound <= twoTo32) {
    const limit = twoTo32 - (twoTo32 % bound);
    for (;;) {
      const value = random(1)[0] ?? 0;
      if (value < limit) return value % bound;
    }
  }
  const range = 2 ** 53;
  const limit = range - (range % bound);
  for (;;) {
    const [high = 0, low = 0] = random(2);
    const value = (high & 0x1f_ff_ff) * twoTo32 + low;
    if (value < limit) return value % bound;
  }
}

export function randomInteger(min: number, max: number, random?: RandomSource) {
  return min + randomBelow(max - min + 1, random);
}

export function shuffle<Item>(items: readonly Item[], random?: RandomSource): Item[] {
  const result = [...items];
  for (let index = result.length - 1; index > 0; index -= 1) {
    const swapIndex = randomBelow(index + 1, random);
    const item = itemAt(result, index);
    result[index] = itemAt(result, swapIndex);
    result[swapIndex] = item;
  }
  return result;
}

export function uniqueIntegers(
  min: number,
  max: number,
  count: number,
  random?: RandomSource,
): number[] | undefined {
  const size = max - min + 1;
  if (count > size) return undefined;
  if (size <= 10_000) {
    const values = Array.from({ length: size }, function valueAt(_, index) {
      return min + index;
    });
    return shuffle(values, random).slice(0, count);
  }
  const drawn = new Set<number>();
  while (drawn.size < count) drawn.add(randomInteger(min, max, random));
  return [...drawn];
}

export function splitIntoGroups<Item>(
  items: readonly Item[],
  groupCount: number,
  random?: RandomSource,
) {
  const groups = Array.from({ length: Math.max(1, groupCount) }, function createGroup(): Item[] {
    return [];
  });
  for (const [index, item] of shuffle(items, random).entries()) {
    groups[index % groups.length]?.push(item);
  }
  return groups;
}
