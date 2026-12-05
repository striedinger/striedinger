import { describe, expect, it } from "vitest";

import { applyDiscounts, calculateTax, compareUnitPrices } from "./pricing";

describe("applyDiscounts", function () {
  it("stacks percentage discounts sequentially", function () {
    const result = applyDiscounts(100, [
      { kind: "percent", value: 20 },
      { kind: "percent", value: 10 },
    ]);
    expect(result.finalPrice).toBeCloseTo(72, 10);
    expect(result.savings).toBeCloseTo(28, 10);
    expect(result.effectivePercent).toBeCloseTo(28, 10);
  });

  it("mixes amounts and percentages and never goes below zero", function () {
    expect(
      applyDiscounts(50, [
        { kind: "amount", value: 10 },
        { kind: "percent", value: 50 },
      ]).finalPrice,
    ).toBe(20);
    expect(applyDiscounts(10, [{ kind: "amount", value: 25 }]).finalPrice).toBe(0);
  });
});

describe("calculateTax", function () {
  it("adds tax to a net amount", function () {
    const result = calculateTax(100, 21, "add");
    expect(result.gross).toBeCloseTo(121, 10);
    expect(result.tax).toBeCloseTo(21, 10);
  });

  it("extracts tax from a gross amount", function () {
    const result = calculateTax(119, 19, "remove");
    expect(result.net).toBeCloseTo(100, 10);
    expect(result.tax).toBeCloseTo(19, 10);
  });
});

describe("compareUnitPrices", function () {
  it("converts between units and finds the cheapest", function () {
    const { unitPrices, cheapestIndex } = compareUnitPrices(
      [
        { price: 3, quantity: 500, unit: "g" },
        { price: 5, quantity: 1, unit: "kg" },
        { price: 2, quantity: 1, unit: "lb" },
      ],
      "kg",
    );
    expect(unitPrices[0]).toBeCloseTo(6, 10);
    expect(unitPrices[1]).toBeCloseTo(5, 10);
    expect(unitPrices[2]).toBeCloseTo(4.409_245, 5);
    expect(cheapestIndex).toBe(2);
  });

  it("skips products measured in another dimension", function () {
    const { unitPrices, cheapestIndex } = compareUnitPrices(
      [
        { price: 2, quantity: 1, unit: "l" },
        { price: 1, quantity: 6, unit: "pcs" },
      ],
      "100 ml",
    );
    expect(unitPrices[0]).toBeCloseTo(0.2, 10);
    expect(unitPrices[1]).toBeNaN();
    expect(cheapestIndex).toBe(0);
  });
});
