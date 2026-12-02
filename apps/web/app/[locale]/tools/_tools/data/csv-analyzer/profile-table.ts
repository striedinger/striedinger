import type { DelimiterChoice } from "../shared/delimited-text";
import type { CellKind } from "../shared/infer-cell-value";
import type { TableInspection } from "../shared/inspect-table";

import { countCodePoints } from "../shared/count-code-points";
import { parseDelimitedText } from "../shared/delimited-text";
import { summarizeNumbers } from "../shared/describe-numbers";
import { classifyCell, inferColumnKind, parseIsoDate } from "../shared/infer-cell-value";
import { inspectTable } from "../shared/inspect-table";

export interface ProfileRequest {
  delimiter: DelimiterChoice;
  hasHeader: boolean;
  /** Counts placeholders such as `NA`, `N/A`, `null`, and `-` as missing. */
  treatPlaceholdersAsMissing: boolean;
  text: string;
}

export interface NumericProfile {
  max: number;
  mean: number;
  median: number;
  min: number;
  outlierCount: number;
  outlierExamples: number[];
  q1: number;
  q3: number;
  standardDeviation: number;
  sum: number;
}

export interface ColumnProfile {
  /** Earliest and latest dates, as ISO strings, for date columns. */
  dateRange: { max: string; min: string } | undefined;
  filledCount: number;
  kind: CellKind;
  /** Shortest, longest, and mean length of the filled cells. */
  lengths: { max: number; mean: number; min: number };
  missingCount: number;
  /** Missing cells per bin of rows, from 0 to 1, for the missing-values overview. */
  missingByBin: number[];
  /** The header, or an empty string when the column has none. */
  name: string;
  numeric: NumericProfile | undefined;
  topValues: Array<{ count: number; value: string }>;
  uniqueCount: number;
}

export interface TableProfile {
  columns: ColumnProfile[];
  duplicateRowCount: number;
  inspection: TableInspection;
  missingCellCount: number;
  rowCount: number;
}

const placeholderPattern = /^(?:na|n\/a|null|none|nan|-|—|\?)$/i;
const maximumBins = 40;
const topValueCount = 5;

/** Profiles every column of delimited text: type, missing values, distribution, and outliers. */
export function profileTable(request: ProfileRequest): TableProfile {
  const parsed = parseDelimitedText(request.text, request.delimiter);
  const inspection = inspectTable(parsed, request.hasHeader);
  const width = parsed.rows.reduce(function widest(max, row) {
    return Math.max(max, row.length);
  }, 0);
  const [headerRow = []] = parsed.rows;
  const rows = request.hasHeader ? parsed.rows.slice(1) : parsed.rows;
  const binCount = Math.max(1, Math.min(maximumBins, rows.length));
  const binSize = rows.length / binCount;

  function isMissing(cell: string) {
    const trimmed = cell.trim();
    return (
      trimmed === "" || (request.treatPlaceholdersAsMissing && placeholderPattern.test(trimmed))
    );
  }

  const seenRows = new Set<string>();
  let duplicateRowCount = 0;
  for (const row of rows) {
    const key = JSON.stringify(row);
    if (seenRows.has(key)) duplicateRowCount += 1;
    else seenRows.add(key);
  }

  let missingCellCount = 0;
  const columns = Array.from(
    { length: width },
    function profileColumn(_, columnIndex): ColumnProfile {
      const counts = new Map<string, number>();
      const kinds: CellKind[] = [];
      const numbers: number[] = [];
      const missingInBin = Array.from({ length: binCount }, function zero() {
        return 0;
      });
      const rowsInBin = Array.from({ length: binCount }, function zero() {
        return 0;
      });
      let missingCount = 0;
      let minLength = Number.POSITIVE_INFINITY;
      let maxLength = 0;
      let totalLength = 0;
      let minDate = Number.POSITIVE_INFINITY;
      let maxDate = Number.NEGATIVE_INFINITY;

      for (const [rowIndex, row] of rows.entries()) {
        const bin = Math.min(binCount - 1, Math.floor(rowIndex / binSize));
        rowsInBin[bin] = (rowsInBin[bin] ?? 0) + 1;
        const cell = row[columnIndex] ?? "";
        if (isMissing(cell)) {
          missingCount += 1;
          missingInBin[bin] = (missingInBin[bin] ?? 0) + 1;
          continue;
        }
        const value = cell.trim();
        counts.set(value, (counts.get(value) ?? 0) + 1);
        const kind = classifyCell(value);
        kinds.push(kind);
        if (kind === "integer" || kind === "number") numbers.push(Number(value));
        if (kind === "date") {
          const time = parseIsoDate(value);
          minDate = Math.min(minDate, time);
          maxDate = Math.max(maxDate, time);
        }
        const length = countCodePoints(value);
        minLength = Math.min(minLength, length);
        maxLength = Math.max(maxLength, length);
        totalLength += length;
      }
      missingCellCount += missingCount;
      const filledCount = rows.length - missingCount;
      const kind = inferColumnKind(kinds);
      const topValues = [...counts.entries()]
        .toSorted(function byCount(left, right) {
          return right[1] - left[1];
        })
        .slice(0, topValueCount)
        .map(function toTopValue([value, count]) {
          return { value, count };
        });

      return {
        name: request.hasHeader ? (headerRow[columnIndex]?.trim() ?? "") : "",
        kind,
        filledCount,
        missingCount,
        uniqueCount: counts.size,
        topValues,
        lengths: {
          min: filledCount ? minLength : 0,
          max: maxLength,
          mean: filledCount ? totalLength / filledCount : 0,
        },
        numeric:
          kind === "integer" || kind === "number" ? describeNumericColumn(numbers) : undefined,
        dateRange:
          kind === "date" && Number.isFinite(minDate)
            ? { min: new Date(minDate).toISOString(), max: new Date(maxDate).toISOString() }
            : undefined,
        missingByBin: missingInBin.map(function toRatio(missing, bin) {
          const total = rowsInBin[bin] ?? 0;
          return total ? missing / total : 0;
        }),
      };
    },
  );

  return { columns, duplicateRowCount, inspection, missingCellCount, rowCount: rows.length };
}

function describeNumericColumn(values: readonly number[]): NumericProfile {
  const summary = summarizeNumbers(values);
  const outliers = values.filter(function isOutlier(value) {
    return value < summary.lowerFence || value > summary.upperFence;
  });
  return {
    min: summary.min,
    max: summary.max,
    sum: summary.sum,
    mean: summary.mean,
    median: summary.median,
    q1: summary.q1,
    q3: summary.q3,
    standardDeviation: summary.count > 1 ? summary.standardDeviation : 0,
    outlierCount: outliers.length,
    outlierExamples: [...new Set(outliers)].slice(0, 5),
  };
}
