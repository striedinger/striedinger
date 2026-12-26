import { describe, expect, it } from "vitest";

import { chooseDetent, stepSpring, stretchPast } from "./sheet-physics";

const detents = [0, 150, 390, 740];

describe("sheet movement", () => {
  it("settles on the height a swipe is heading for", () => {
    expect(chooseDetent(detents, 400, 0)).toBe(390);
    expect(chooseDetent(detents, 420, 1_800)).toBe(740);
    expect(chooseDetent(detents, 350, -900)).toBe(150);
    expect(chooseDetent(detents, 130, -900)).toBe(0);
  });

  it("comes to rest at its target without a visible bounce", () => {
    const positions = Array.from({ length: 60 }, (_value, index) =>
      stepSpring({ position: 0, velocity: 0 }, 390, (index + 1) / 60),
    );
    expect(positions.at(-1)?.position).toBeCloseTo(390, 0);
    expect(Math.max(...positions.map(({ position }) => position))).toBeLessThan(396);
  });

  it("resists being pulled past its full height", () => {
    expect(stretchPast(700, 740)).toBe(700);
    expect(stretchPast(840, 740)).toBeLessThan(790);
    expect(stretchPast(5_000, 740)).toBeLessThan(810);
  });
});
