import type { HistogramBin } from "../shared/describe-numbers";

import { binValues, niceStep } from "../shared/describe-numbers";
import { classifyCell, parseIsoDate } from "../shared/infer-cell-value";

export const chartTypes = ["bar", "line", "area", "scatter", "histogram", "pie"] as const;
export type ChartType = (typeof chartTypes)[number];

export const aggregations = ["sum", "average", "count", "min", "max", "none"] as const;
export type Aggregation = (typeof aggregations)[number];

export interface ChartConfig {
  readonly aggregation: Aggregation;
  readonly binCount: number;
  readonly type: ChartType;
  readonly xColumn: number;
  readonly yColumns: readonly number[];
}

export interface ChartSeries {
  readonly colorIndex: number;
  readonly name: string;
  values: readonly number[];
}

export type ChartData =
  | {
      readonly kind: "categorical";
      readonly categories: readonly string[];
      readonly series: readonly ChartSeries[];
      readonly truncated: boolean;
    }
  | { readonly kind: "empty" }
  | { readonly kind: "histogram"; readonly bins: readonly HistogramBin[]; readonly name: string }
  | {
      readonly kind: "scatter";
      readonly series: Array<{
        readonly colorIndex: number;
        readonly name: string;
        readonly points: Array<{ readonly x: number; readonly y: number; readonly label: string }>;
      }>;
    };

export const maximumSeries = 8;
const maximumCategories = 400;
const maximumPieSlices = 8;
const maximumScatterPoints = 5_000;

export function readNumber(cell: string | undefined) {
  if (cell === undefined) return Number.NaN;
  const cleaned = cell.trim().replaceAll(/[\s,$€£¥%]/gu, "");
  if (cleaned === "") return Number.NaN;
  const value = Number(cleaned);
  return Number.isFinite(value) ? value : Number.NaN;
}

function aggregate(values: readonly number[], aggregation: Aggregation) {
  if (aggregation === "count") return values.length;
  const numbers = values.filter(function isNumber(value) {
    return !Number.isNaN(value);
  });
  if (numbers.length === 0) return 0;
  if (aggregation === "min" || aggregation === "max") {
    let extreme = numbers[0] ?? 0;
    for (const value of numbers) {
      extreme = aggregation === "min" ? Math.min(extreme, value) : Math.max(extreme, value);
    }
    return extreme;
  }
  let sum = 0;
  for (const value of numbers) sum += value;
  return aggregation === "average" ? sum / numbers.length : sum;
}

function readYearMonth(label: string) {
  return parseIsoDate(`${label}-01`);
}

export const otherCategory = "\u0000other";

export function buildChartData(
  headers: readonly string[],
  rows: ReadonlyArray<readonly string[]>,
  config: ChartConfig,
): ChartData {
  const yColumns = config.yColumns.slice(0, config.type === "pie" ? 1 : maximumSeries);
  function seriesName(column: number) {
    return headers[column] ?? "";
  }

  if (config.type === "histogram") {
    const [column] = yColumns;
    if (column === undefined) return { kind: "empty" };
    const values = rows
      .map(function readValue(row) {
        return readNumber(row[column]);
      })
      .filter(function isNumber(value) {
        return !Number.isNaN(value);
      });
    if (values.length === 0) return { kind: "empty" };
    return {
      kind: "histogram",
      bins: binValues(values, config.binCount),
      name: seriesName(column),
    };
  }

  if (config.type === "scatter") {
    const series = yColumns.map(function buildSeries(column) {
      const points: Array<{ readonly x: number; readonly y: number; readonly label: string }> = [];
      for (const row of rows) {
        const xCell = row[config.xColumn] ?? "";
        const x = classifyCell(xCell) === "date" ? parseIsoDate(xCell) : readNumber(xCell);
        const y = readNumber(row[column]);
        if (!Number.isNaN(x) && !Number.isNaN(y) && points.length < maximumScatterPoints) {
          points.push({ x, y, label: xCell });
        }
      }
      return { colorIndex: column, name: seriesName(column), points };
    });
    return series.some(function hasPoints(item: { readonly points: readonly unknown[] }) {
      return item.points.length > 0;
    })
      ? { kind: "scatter", series }
      : { kind: "empty" };
  }

  const groups = new Map<string, number[][]>();
  const categoryOrder: string[] = [];
  const valueColumns = config.aggregation === "count" || yColumns.length === 0 ? [] : yColumns;
  for (const [rowIndex, row] of rows.entries()) {
    const label = (row[config.xColumn] ?? "").trim();
    const key = config.aggregation === "none" ? `${rowIndex}\u0000${label}` : label;
    let group = groups.get(key);
    if (!group) {
      group =
        valueColumns.length > 0
          ? valueColumns.map(function emptyList() {
              return [];
            })
          : [[]];
      groups.set(key, group);
      categoryOrder.push(key);
    }
    if (valueColumns.length === 0) group[0]?.push(1);
    for (const [seriesIndex, column] of valueColumns.entries()) {
      group[seriesIndex]?.push(readNumber(row[column]));
    }
  }

  const isOrdered = config.type === "line" || config.type === "area";
  const labels = categoryOrder.map(function toLabel(key) {
    return config.aggregation === "none" ? key.slice(key.indexOf("\u0000") + 1) : key;
  });
  let order = categoryOrder.map(function toIndex(_, index) {
    return index;
  });
  if (isOrdered && config.aggregation !== "none") {
    const kinds = new Set(
      labels.map(function mapClassifyCell(entryValue) {
        return classifyCell(entryValue);
      }),
    );
    kinds.delete("empty");
    const sortKey =
      [...kinds].every(function isNumeric(kind) {
        return kind === "integer" || kind === "number";
      }) && kinds.size > 0
        ? readNumber
        : kinds.size === 1 && kinds.has("date")
          ? parseIsoDate
          : labels.every(function isYearMonth(label) {
                return /^\d{4}-\d{2}$/u.test(label);
              })
            ? readYearMonth
            : undefined;
    if (sortKey) {
      order = order.toSorted(function compareCategories(left, right) {
        return sortKey(labels[left] ?? "") - sortKey(labels[right] ?? "");
      });
    }
  }

  const aggregation = config.aggregation === "none" ? "sum" : config.aggregation;
  const series: ChartSeries[] = (valueColumns.length > 0 ? valueColumns : [-1]).map(
    function buildSeries(column, seriesIndex) {
      return {
        colorIndex: Math.max(0, column),
        name: column === -1 ? "" : seriesName(column),
        values: order.map(function aggregateCategory(categoryIndex) {
          const group = groups.get(categoryOrder[categoryIndex] ?? "");
          return aggregate(
            group?.[seriesIndex] ?? [],
            valueColumns.length > 0 ? aggregation : "count",
          );
        }),
      };
    },
  );
  let categories = order.map(function toLabel(index) {
    return labels[index] ?? "";
  });

  if (config.type === "pie") {
    const [first] = series;
    if (!first) return { kind: "empty" };
    const slices = categories
      .map(function toSlice(category, index) {
        return { category, value: Math.max(0, first.values[index] ?? 0) };
      })
      .filter(function isPositive(slice: { readonly category: string; readonly value: number }) {
        return slice.value > 0;
      })
      .toSorted(function byValue(
        left: { readonly category: string; readonly value: number },
        right: { readonly category: string; readonly value: number },
      ) {
        return right.value - left.value;
      });
    const kept = slices.slice(0, maximumPieSlices - 1);
    const rest = slices.slice(maximumPieSlices - 1);
    if (rest.length === 1 && rest[0]) kept.push(rest[0]);
    const otherTotal =
      rest.length > 1
        ? rest.reduce(function total(
            sum,
            slice: { readonly category: string; readonly value: number },
          ) {
            return sum + slice.value;
          }, 0)
        : 0;
    categories = kept.map(function toCategory(slice: {
      readonly category: string;
      readonly value: number;
    }) {
      return slice.category;
    });
    const values = kept.map(function toValue(slice: {
      readonly category: string;
      readonly value: number;
    }) {
      return slice.value;
    });
    if (otherTotal > 0) {
      categories.push(otherCategory);
      values.push(otherTotal);
    }
    if (values.length === 0) return { kind: "empty" };
    return { kind: "categorical", categories, series: [{ ...first, values }], truncated: false };
  }

  const truncated = categories.length > maximumCategories;
  if (categories.length === 0) return { kind: "empty" };
  for (const item of series) item.values = item.values.slice(0, maximumCategories);
  return {
    kind: "categorical",
    categories: categories.slice(0, maximumCategories),
    series,
    truncated,
  };
}

export function getNiceTicks(minimum: number, maximum: number, targetCount = 5) {
  let low = Math.min(minimum, maximum);
  let high = Math.max(minimum, maximum);
  if (low === high) {
    low = low === 0 ? 0 : Math.min(0, low);
    high = high === 0 ? 1 : Math.max(0, high);
  }
  const step = niceStep((high - low) / Math.max(1, targetCount));
  const start = Math.floor(low / step) * step;
  const end = Math.ceil(high / step) * step;
  const ticks: number[] = [];
  for (let value = start; value <= end + step / 2; value += step) {
    ticks.push(Math.abs(value) < step / 1e6 ? 0 : Number(value.toPrecision(12)));
  }
  return ticks;
}
