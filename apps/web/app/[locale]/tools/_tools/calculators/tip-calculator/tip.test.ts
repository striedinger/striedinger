import { describe, expect, it } from "vitest";

import { splitEvenly, splitUnevenly, sumAmounts } from "./tip";

describe("splitEvenly", function () {
  it("tips and splits a bill", function () {
    const result = splitEvenly({
      bill: 100,
      tax: 0,
      tipPercent: 18,
      tipOnPreTax: true,
      people: 4,
      rounding: "none",
    });
    expect(result.tip).toBeCloseTo(18, 10);
    expect(result.total).toBeCloseTo(118, 10);
    expect(result.perPerson).toBeCloseTo(29.5, 10);
  });

  it("tips on the pre-tax amount or on the total", function () {
    const base = { bill: 100, tax: 10, tipPercent: 20, people: 1, rounding: "none" } as const;
    expect(splitEvenly({ ...base, tipOnPreTax: true }).tip).toBeCloseTo(20, 10);
    expect(splitEvenly({ ...base, tipOnPreTax: false }).tip).toBeCloseTo(22, 10);
  });

  it("rounds up per person or the total and adjusts the tip", function () {
    const base = { bill: 87.4, tax: 0, tipPercent: 15, tipOnPreTax: true, people: 3 } as const;
    const perPerson = splitEvenly({ ...base, rounding: "per-person" });
    expect(perPerson.perPerson).toBe(34);
    expect(perPerson.total).toBe(102);
    expect(perPerson.tip).toBeCloseTo(14.6, 10);
    const total = splitEvenly({ ...base, rounding: "total" });
    expect(total.total).toBe(101);
    expect(total.perPerson).toBeCloseTo(33.666_667, 5);
  });

  it("does not round up a total that is already whole", function () {
    const result = splitEvenly({
      bill: 50,
      tax: 0,
      tipPercent: 20,
      tipOnPreTax: true,
      people: 2,
      rounding: "per-person",
    });
    expect(result.perPerson).toBe(30);
  });
});

describe("splitUnevenly", function () {
  it("shares common items equally and tax in proportion", function () {
    const [first, second] = splitUnevenly({
      people: [{ amount: 30 }, { amount: 10 }],
      shared: 20,
      tax: 6,
      tipPercent: 10,
      tipOnPreTax: true,
    });
    expect(first?.subtotal).toBe(40);
    expect(first?.tax).toBeCloseTo(4, 10);
    expect(first?.tip).toBeCloseTo(4, 10);
    expect(first?.total).toBeCloseTo(48, 10);
    expect(second?.total).toBeCloseTo(24, 10);
  });
});

describe("sumAmounts", function () {
  it("adds typed items and accepts a decimal comma", function () {
    expect(sumAmounts("12.50 + 8 + 3")).toBeCloseTo(23.5, 10);
    expect(sumAmounts("12,50+7,5")).toBeCloseTo(20, 10);
    expect(sumAmounts("")).toBe(0);
    expect(sumAmounts("12 + abc")).toBeNaN();
  });
});
