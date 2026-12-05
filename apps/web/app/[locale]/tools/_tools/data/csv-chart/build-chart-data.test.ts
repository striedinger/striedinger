import { describe, expect, it } from "vitest";

import { buildChartData, getNiceTicks, otherCategory, readNumber } from "./build-chart-data";

const headers = ["month", "region", "sales", "costs"];
const rows = [
  ["2024-03", "North", "30", "10"],
  ["2024-01", "South", "10", "5"],
  ["2024-01", "North", "20", "8"],
  ["2024-02", "South", "$1,000", "x"],
];

describe("buildChartData", function () {
  it("aggregates series by category", function () {
    expect(
      buildChartData(headers, rows, {
        type: "bar",
        xColumn: 1,
        yColumns: [2, 3],
        aggregation: "sum",
        binCount: 10,
      }),
    ).toEqual({
      kind: "categorical",
      categories: ["North", "South"],
      series: [
        { colorIndex: 2, name: "sales", values: [50, 1010] },
        { colorIndex: 3, name: "costs", values: [18, 5] },
      ],
      truncated: false,
    });
    const averaged = buildChartData(headers, rows, {
      type: "bar",
      xColumn: 1,
      yColumns: [2],
      aggregation: "average",
      binCount: 10,
    });
    expect(averaged).toMatchObject({ series: [{ values: [25, 505] }] });
  });

  it("counts rows per category without a value column", function () {
    expect(
      buildChartData(headers, rows, {
        type: "bar",
        xColumn: 1,
        yColumns: [],
        aggregation: "count",
        binCount: 10,
      }),
    ).toMatchObject({ categories: ["North", "South"], series: [{ values: [2, 2] }] });
  });

  it("orders line categories by date", function () {
    expect(
      buildChartData(headers, rows, {
        type: "line",
        xColumn: 0,
        yColumns: [2],
        aggregation: "sum",
        binCount: 10,
      }),
    ).toMatchObject({
      categories: ["2024-01", "2024-02", "2024-03"],
      series: [{ values: [30, 1000, 30] }],
    });
  });

  it("builds scatter points and histogram bins from numeric cells", function () {
    expect(
      buildChartData(headers, rows, {
        type: "scatter",
        xColumn: 3,
        yColumns: [2],
        aggregation: "none",
        binCount: 10,
      }),
    ).toMatchObject({
      kind: "scatter",
      series: [
        {
          points: [
            { x: 10, y: 30 },
            { x: 5, y: 10 },
            { x: 8, y: 20 },
          ],
        },
      ],
    });
    const histogram = buildChartData(headers, rows, {
      type: "histogram",
      xColumn: 0,
      yColumns: [2],
      aggregation: "none",
      binCount: 2,
    });
    expect(histogram).toMatchObject({ kind: "histogram", bins: [{ count: 3 }, { count: 1 }] });
  });

  it("folds small pie slices into Other", function () {
    const many = Array.from({ length: 12 }, function createRow(_, index) {
      return [`c${index}`, String(12 - index)];
    });
    const pie = buildChartData(["name", "value"], many, {
      type: "pie",
      xColumn: 0,
      yColumns: [1],
      aggregation: "sum",
      binCount: 10,
    });
    expect(pie).toMatchObject({ kind: "categorical" });
    const { categories, series } = pie as Extract<typeof pie, { kind: "categorical" }>;
    expect(categories).toHaveLength(8);
    expect(categories.at(-1)).toBe(otherCategory);
    expect(series[0]?.values.at(-1)).toBe(5 + 4 + 3 + 2 + 1);
  });
});

describe("chart helpers", function () {
  it("reads formatted numbers", function () {
    expect(readNumber("$1,234.5")).toBe(1234.5);
    expect(readNumber("12%")).toBe(12);
    expect(readNumber("n/a")).toBeNaN();
  });

  it("picks round ticks that cover the range", function () {
    expect(getNiceTicks(0, 1010)).toEqual([0, 500, 1000, 1500]);
    expect(getNiceTicks(-3, 7)).toEqual([-4, -2, 0, 2, 4, 6, 8]);
    expect(getNiceTicks(5, 5)).toEqual([0, 1, 2, 3, 4, 5]);
  });
});
