export type RandomSource = () => number;

export function createSeededRandom(seed: number): RandomSource {
  let state = seed % 2_147_483_647;
  if (state <= 0) state += 2_147_483_646;
  return function nextRandom() {
    state = (state * 16_807) % 2_147_483_647;
    return (state - 1) / 2_147_483_646;
  };
}

export function randomBetween(random: RandomSource, minimum: number, maximum: number): number {
  return minimum + random() * (maximum - minimum);
}

export function randomItem<T>(random: RandomSource, items: readonly T[]): T {
  const item = items[Math.floor(random() * items.length)] ?? items[0];
  if (item === undefined) throw new RangeError("Cannot pick from an empty list");
  return item;
}
