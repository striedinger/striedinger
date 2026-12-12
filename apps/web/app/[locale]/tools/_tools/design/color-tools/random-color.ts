import type { Hsva } from "../shared/color";

export interface RandomColorLocks {
  readonly hue: boolean;
  readonly saturation: boolean;
}

export function createRandomColor(current: Hsva, locks: RandomColorLocks, random: () => number) {
  return {
    h: locks.hue ? current.h : random() * 360,
    s: locks.saturation ? current.s : random(),
    v: 0.25 + random() * 0.75,
    alpha: 1,
  } satisfies Hsva;
}

const recentColorLimit = 12;

export function addRecentColor(recent: readonly string[], hex: string) {
  return [
    hex,
    ...recent.filter(function isOther(item) {
      return item !== hex;
    }),
  ].slice(0, recentColorLimit);
}
