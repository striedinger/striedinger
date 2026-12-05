import { describe, expect, it } from "vitest";

import { formatDiceFormula, parseDiceNotation, rollDice } from "./dice";
import {
  randomBelow,
  shuffle,
  splitIntoGroups,
  uniqueIntegers,
  type RandomSource,
} from "./secure-random";

function sequenceSource(values: readonly number[]): RandomSource {
  let position = 0;
  return function nextValues(count) {
    const result = new Uint32Array(count);
    for (let index = 0; index < count; index += 1) {
      result[index] = values[position % values.length] ?? 0;
      position += 1;
    }
    return result;
  };
}

function compareNumbers(left: number, right: number) {
  return left - right;
}

function formulaOf(notation: string) {
  const formula = parseDiceNotation(notation);
  if (!formula) throw new Error(`Invalid test notation ${notation}`);
  return formula;
}

describe("randomBelow", function () {
  it("rejects values from the biased tail of the 32-bit range", function () {
    const source = sequenceSource([4_294_967_295, 7]);
    expect(randomBelow(10, source)).toBe(7);
  });

  it("stays within its bound", function () {
    for (let attempt = 0; attempt < 200; attempt += 1) {
      const value = randomBelow(6);
      expect(value).toBeGreaterThanOrEqual(0);
      expect(value).toBeLessThan(6);
    }
  });
});

describe("lists", function () {
  it("shuffles without losing items and picks unique values", function () {
    expect(shuffle([1, 2, 3, 4, 5]).toSorted(compareNumbers)).toEqual([1, 2, 3, 4, 5]);
    const unique = uniqueIntegers(1, 10, 10);
    expect(unique).toHaveLength(10);
    expect(new Set(unique).size).toBe(10);
    expect(uniqueIntegers(1, 3, 4)).toBeUndefined();
  });

  it("splits teams evenly", function () {
    const sizes = splitIntoGroups(["a", "b", "c", "d", "e", "f", "g"], 3).map(function size(group) {
      return group.length;
    });
    expect(sizes.toSorted(compareNumbers)).toEqual([2, 2, 3]);
  });
});

describe("dice notation", function () {
  it("parses dice, percentile dice, and modifiers", function () {
    expect(parseDiceNotation("3d6+2")).toEqual({
      dice: [{ count: 3, sides: 6, sign: 1 }],
      modifier: 2,
    });
    expect(formatDiceFormula(formulaOf(" d% - 1d4 - 1 "))).toBe("1d100-1d4-1");
    expect(parseDiceNotation("2d")).toBeUndefined();
    expect(parseDiceNotation("500d6")).toBeUndefined();
    expect(parseDiceNotation("3d6*2")).toBeUndefined();
  });

  it("totals every die and the modifier", function () {
    const roll = rollDice(formulaOf("2d6+3"), sequenceSource([0, 5]));
    expect(roll.rolls[0]?.values).toEqual([1, 6]);
    expect(roll.total).toBe(10);
  });
});
