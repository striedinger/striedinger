"use client";
import type * as React from "react";

import { DownloadIcon } from "@workspace/icons/download-icon";
import { Text } from "@workspace/ui/components/text";
import { cn } from "@workspace/ui/lib/utils";
import { useRef, useState } from "react";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { DelimiterChoice } from "../shared/delimited-text";
import type { Aggregation, ChartData, ChartType } from "./build-chart-data";
import type { CategoricalLayout } from "./categorical-chart";
import type { CsvChartMessageKey } from "./csv-chart-messages";
import type { PieSlice } from "./pie-chart";

import { iosChipButtonClassName } from "../../../../../../components/ios/ios-button-styles";
import { IosListSection } from "../../../../../../components/ios/ios-list-section";
import { IosSegmentedControl } from "../../../../../../components/ios/ios-segmented-control";
import { IosSwitchRow } from "../../../../../../components/ios/ios-switch-row";
import { formatMessage } from "../../../../../../components/tools/tool-messages";
import { ToolNumberRow } from "../../../../../../components/tools/tool-number-row";
import { ToolSelectRow } from "../../../../../../components/tools/tool-select-row";
import { formatBytes } from "../../../../../../lib/format-bytes";
import { getDateTimeFormat, getNumberFormat } from "../../../../../../lib/intl-cache";
import { getBaseName } from "../../../../../../lib/tools/file-names";
import { useDebouncedValue } from "../../../../../../lib/tools/use-debounced-value";
import { getDelimiterOptions } from "../shared/delimiter-messages";
import { classifyCell } from "../shared/infer-cell-value";
import { maximumFileBytes, maximumTextCharacters } from "../shared/limits";
import { getTextSourceLabels } from "../shared/text-source-messages";
import { TextSourcePane } from "../shared/text-source-pane";
import { useParsedTable } from "../shared/use-parsed-table";
import {
  aggregations,
  buildChartData,
  chartTypes,
  maximumSeries,
  otherCategory,
  readNumber,
} from "./build-chart-data";
import { CategoricalChart } from "./categorical-chart";
import { ChartDataTable } from "./chart-data-table";
import { ChartLegend } from "./chart-legend";
import { chartPaletteClassName, getSeriesColor, otherSliceColor } from "./chart-palette";
import { downloadChart } from "./export-chart";
import { PieChart } from "./pie-chart";
import { ScatterChart } from "./scatter-chart";
import { useElementWidth } from "./use-element-width";

interface CsvChartProps {
  readonly locale: string;
  readonly messages: ToolMessages<CsvChartMessageKey>;
}

type BarLayout = "grouped" | "horizontal" | "stacked";

const sample = `month,region,revenue,costs,customers
2024-01,North,42000,30500,310
2024-01,South,36500,27000,280
2024-02,North,45500,31000,334
2024-02,South,38000,28500,291
2024-03,North,51000,33500,362
2024-03,South,41000,29000,305
2024-04,North,49500,34000,351
2024-04,South,44500,30500,322
2024-05,North,56000,36000,390
2024-05,South,47000,31500,340
2024-06,North,60500,37500,415
2024-06,South,50500,33000,362`;

const chartTypeLabelKeys = {
  bar: "Bar",
  line: "Line",
  area: "Area",
  scatter: "Scatter",
  histogram: "Histogram",
  pie: "Pie",
} as const satisfies Record<ChartType, CsvChartMessageKey>;

const aggregationLabelKeys = {
  sum: "Sum",
  average: "Average",
  count: "Count",
  min: "Minimum",
  max: "Maximum",
  none: "No aggregation",
} as const satisfies Record<Aggregation, CsvChartMessageKey>;

const maximumScatterSeries = 3;
const maximumTableRows = 500;
const numericSampleRows = 200;

function isNumericColumn(rows: ReadonlyArray<readonly string[]>, column: number) {
  let filled = 0;
  let numeric = 0;
  for (const row of rows.slice(0, numericSampleRows)) {
    const cell = row[column]?.trim() ?? "";
    if (cell === "") continue;
    filled += 1;
    if (!Number.isNaN(readNumber(cell))) numeric += 1;
  }
  return filled > 0 && numeric / filled >= 0.8;
}

function getSeriesLimit(type: ChartType) {
  if (type === "pie" || type === "histogram") return 1;
  return type === "scatter" ? maximumScatterSeries : maximumSeries;
}

export function CsvChart({ locale, messages }: CsvChartProps): React.JSX.Element {
  const [text, setText] = useState("");
  const [fileName, setFileName] = useState("chart");
  const [delimiter, setDelimiter] = useState<DelimiterChoice>("auto");
  const [hasHeader, setHasHeader] = useState(true);
  const [type, setType] = useState<ChartType>("bar");
  const [barLayout, setBarLayout] = useState<BarLayout>("grouped");
  const [isDonut, setIsDonut] = useState(false);
  const [aggregation, setAggregation] = useState<Aggregation>("sum");
  const [binCount, setBinCount] = useState(12);
  const [xChoice, setXChoice] = useState<number | undefined>();
  const [yChoices, setYChoices] = useState<number[] | undefined>();
  const svgRef = useRef<SVGSVGElement>(null);
  const surfaceRef = useRef<HTMLDivElement>(null);
  const { elementRef, width } = useElementWidth<HTMLDivElement>(640);
  const debouncedText = useDebouncedValue(text, 300);
  const isTooLarge = debouncedText.length > maximumTextCharacters;
  const { failed, isPending, response } = useParsedTable(
    debouncedText.trim() && !isTooLarge ? { delimiter, hasHeader, text: debouncedText } : null,
  );
  const valueFormat = getNumberFormat(locale, { maximumFractionDigits: 2 });
  const tickFormat = getNumberFormat(locale, { notation: "compact", maximumFractionDigits: 1 });
  const percentFormat = getNumberFormat(locale, { style: "percent", maximumFractionDigits: 1 });
  const dateFormat = getDateTimeFormat(locale, { dateStyle: "medium", timeZone: "UTC" });

  const allRows = response?.rows ?? [];
  const columnCount = allRows.reduce(function widest(max, row: readonly string[]) {
    return Math.max(max, row.length);
  }, 0);
  const [headerRow = []] = allRows;
  const headers = Array.from({ length: columnCount }, function nameColumn(_, index) {
    const header = hasHeader ? headerRow[index]?.trim() : undefined;
    return header === undefined || header === ""
      ? formatMessage(messages["Column {number}"], { number: index + 1 })
      : header;
  });
  const dataRows = hasHeader ? allRows.slice(1) : allRows;
  const numericColumns = headers
    .map(function toIndex(_, index) {
      return index;
    })
    .filter(function isNumeric(index) {
      return isNumericColumn(dataRows, index);
    });
  const firstCategoryColumn = headers.findIndex(function isCategory(_, index) {
    return !numericColumns.includes(index);
  });
  const defaultX = Math.max(0, firstCategoryColumn);
  const xColumn = xChoice !== undefined && xChoice < columnCount ? xChoice : defaultX;
  const valueColumns =
    aggregation === "count" && type !== "scatter" && type !== "histogram"
      ? headers.map(function toIndex(_, index) {
          return index;
        })
      : numericColumns;
  const seriesLimit = getSeriesLimit(type);
  const chosenY = (
    yChoices ??
    valueColumns.filter(function isNotX(index) {
      return index !== xColumn;
    })
  ).filter(function isAvailable(index) {
    return valueColumns.includes(index);
  });
  const yColumns = chosenY.slice(0, seriesLimit);
  const data: ChartData =
    columnCount > 0 && yColumns.length > 0
      ? buildChartData(headers, dataRows, {
          type,
          xColumn,
          yColumns,
          aggregation,
          binCount: Math.min(100, Math.max(1, Math.floor(binCount) || 1)),
        })
      : { kind: "empty" };

  const xIsDate =
    data.kind === "scatter" &&
    data.series.some(function hasDatePoint(item: {
      readonly colorIndex: number;
      readonly name: string;
      readonly points: ReadonlyArray<{
        readonly x: number;
        readonly y: number;
        readonly label: string;
      }>;
    }) {
      const [first] = item.points;
      return first !== undefined && classifyCell(first.label) === "date";
    });

  function formatValue(value: number) {
    return valueFormat.format(value);
  }

  function formatTick(value: number) {
    return tickFormat.format(value);
  }

  function formatX(value: number) {
    return xIsDate ? dateFormat.format(new Date(value)) : tickFormat.format(value);
  }

  function formatPercent(share: number) {
    return percentFormat.format(share);
  }

  function nameCategory(category: string) {
    return category === otherCategory ? messages.Other : category;
  }

  const seriesNames = yColumns
    .map(function readName(index) {
      return headers[index] ?? "";
    })
    .join(", ");
  const chartLabel =
    type === "histogram"
      ? formatMessage(messages["{type} of {values}"], {
          type: messages[chartTypeLabelKeys[type]],
          values: seriesNames,
        })
      : formatMessage(messages["{type} of {values} by {category}"], {
          type: messages[chartTypeLabelKeys[type]],
          values: seriesNames,
          category: headers[xColumn] ?? "",
        });

  const pieSlices: PieSlice[] =
    data.kind === "categorical" && type === "pie"
      ? data.categories.map(function toSlice(category, index) {
          return {
            name: nameCategory(category),
            value: data.series[0]?.values[index] ?? 0,
            color: category === otherCategory ? otherSliceColor : getSeriesColor(index),
          };
        })
      : [];

  const legendItems =
    type === "pie"
      ? pieSlices
      : data.kind === "categorical" || data.kind === "scatter"
        ? data.series.map(function toLegendItem(item: {
            readonly colorIndex: number;
            readonly name: string;
          }) {
            return { name: item.name, color: getSeriesColor(item.colorIndex) };
          })
        : [];

  function getTable(): { readonly columns: readonly string[]; readonly rows: readonly string[][] } {
    if (data.kind === "categorical") {
      return {
        columns: [
          messages.Category,
          ...data.series.map(function readName(item: { readonly name: string }) {
            return item.name;
          }),
        ],
        rows: data.categories.map(function toRow(category, index) {
          return [
            nameCategory(category),
            ...data.series.map(function readValue(item: {
              readonly values: readonly (number | null)[];
            }) {
              return formatValue(item.values[index] ?? 0);
            }),
          ];
        }),
      };
    }
    if (data.kind === "histogram") {
      return {
        columns: [messages.Range, messages.Count],
        rows: data.bins.map(function toRow(bin) {
          return [`${formatValue(bin.start)} – ${formatValue(bin.end)}`, formatValue(bin.count)];
        }),
      };
    }
    if (data.kind === "scatter") {
      return {
        columns: [messages.Series, headers[xColumn] ?? "", messages.Values],
        rows: data.series
          .flatMap(function toRows(item: {
            readonly colorIndex: number;
            readonly name: string;
            readonly points: ReadonlyArray<{
              readonly x: number;
              readonly y: number;
              readonly label: string;
            }>;
          }) {
            return item.points.map(function toRow(point) {
              return [item.name, point.label, formatValue(point.y)];
            });
          })
          .slice(0, maximumTableRows),
      };
    }
    return { columns: [], rows: [] };
  }

  async function exportChart(format: "png" | "svg") {
    const svg = svgRef.current;
    const surface = surfaceRef.current;
    if (!svg || !surface) return;
    await downloadChart(svg, getComputedStyle(surface).backgroundColor, format, fileName);
  }
  function toggleY(index: number, isOn: boolean) {
    if (seriesLimit === 1) {
      setYChoices([index]);
      return;
    }
    setYChoices(
      isOn
        ? [...yColumns, index].slice(-seriesLimit)
        : yColumns.filter(function isOther(other) {
            return other !== index;
          }),
    );
  }

  const chartWidth = Math.max(240, width);
  const categoricalLayout: CategoricalLayout =
    type === "bar" ? barLayout : type === "line" ? "line" : "area";
  const columnOptions = headers.map(function createOption(name, index) {
    return { value: String(index), label: name };
  });
  const table = getTable();
  const inputError = isTooLarge
    ? formatMessage(messages["The input is too large. The limit is {size}."], {
        size: formatBytes(maximumTextCharacters),
      })
    : failed
      ? messages["Something went wrong. Try again."]
      : undefined;

  return (
    <div className="flex flex-col gap-6">
      <TextSourcePane
        heading={messages.Input}
        value={text}
        accept=".csv,.tsv,.txt,text/csv,text/tab-separated-values,text/plain"
        maximumBytes={Math.min(maximumFileBytes, maximumTextCharacters)}
        sample={sample}
        size="sm"
        labels={getTextSourceLabels(messages, messages["Paste CSV or TSV"])}
        footer={messages["Everything runs on this device. Nothing is uploaded."]}
        error={inputError}
        onFileName={function rememberFileName(name) {
          setFileName(getBaseName(name));
        }}
        onChange={setText}
      />
      <IosListSection className="px-0" header={messages.Options}>
        <ToolSelectRow
          label={messages.Delimiter}
          value={delimiter}
          options={getDelimiterOptions(messages, true)}
          onChange={setDelimiter}
        />
        <IosSwitchRow
          label={messages["First row is a header"]}
          checked={hasHeader}
          onCheckedChange={setHasHeader}
        />
      </IosListSection>
      {columnCount > 0 ? (
        <div className="grid items-start gap-6 lg:grid-cols-2 lg:gap-5">
          <IosListSection className="px-0" header={messages.Chart}>
            <ToolSelectRow
              label={messages["Chart type"]}
              value={type}
              options={chartTypes.map(function createOption(value) {
                return { value, label: messages[chartTypeLabelKeys[value]] };
              })}
              onChange={setType}
            />
            {type === "pie" ? (
              <IosSwitchRow label={messages.Donut} checked={isDonut} onCheckedChange={setIsDonut} />
            ) : null}
            {type === "histogram" ? null : (
              <ToolSelectRow
                label={type === "scatter" ? messages["X values"] : messages.Categories}
                value={String(xColumn)}
                options={columnOptions}
                onChange={function chooseX(value) {
                  setXChoice(Number(value));
                }}
              />
            )}
            {type === "scatter" || type === "histogram" ? null : (
              <ToolSelectRow
                label={messages.Aggregation}
                value={aggregation}
                options={aggregations.map(function createOption(value) {
                  return { value, label: messages[aggregationLabelKeys[value]] };
                })}
                onChange={setAggregation}
              />
            )}
            {type === "histogram" ? (
              <ToolNumberRow
                label={messages.Bins}
                value={binCount}
                min={1}
                max={100}
                step={1}
                onChange={setBinCount}
              />
            ) : null}
            {seriesLimit === 1 ? (
              <ToolSelectRow
                label={messages.Values}
                value={String(yColumns[0] ?? "")}
                options={[
                  ...(yColumns.length === 0 ? [{ value: "", label: "—" }] : []),
                  ...valueColumns.map(function createOption(index) {
                    return { value: String(index), label: headers[index] ?? "" };
                  }),
                ]}
                onChange={function chooseY(value) {
                  if (value !== "") toggleY(Number(value), true);
                }}
              />
            ) : null}
          </IosListSection>
          {seriesLimit > 1 ? (
            <IosListSection
              className="px-0"
              header={messages.Series}
              footer={formatMessage(messages["Up to {count} series."], { count: seriesLimit })}
            >
              {valueColumns.slice(0, 40).map(function renderSeriesSwitch(index) {
                return (
                  <IosSwitchRow
                    key={index}
                    label={headers[index] ?? ""}
                    checked={yColumns.includes(index)}
                    onCheckedChange={function toggle(isOn) {
                      toggleY(index, isOn);
                    }}
                  />
                );
              })}
            </IosListSection>
          ) : null}
        </div>
      ) : null}
      {type === "bar" && columnCount > 0 ? (
        <IosSegmentedControl
          label={messages.Layout}
          value={barLayout}
          options={[
            { value: "grouped", label: messages.Grouped },
            { value: "stacked", label: messages.Stacked },
            { value: "horizontal", label: messages.Horizontal },
          ]}
          onChange={setBarLayout}
        />
      ) : null}
      {columnCount > 0 ? (
        <section
          aria-busy={isPending}
          className="flex flex-col gap-2 transition-opacity duration-200 aria-busy:opacity-60 motion-reduce:transition-none"
        >
          <div className="flex min-h-9 items-end justify-between gap-3 px-5">
            <Text as="h2" className="text-ios-subheadline font-semibold text-ios-secondary-label">
              {messages.Chart}
            </Text>
            <span className="flex gap-2">
              {(["svg", "png"] as const).map(function renderExportButton(format) {
                return (
                  <button
                    key={format}
                    type="button"
                    disabled={data.kind === "empty"}
                    className={cn(iosChipButtonClassName, "gap-1.5 [&_svg]:size-4")}
                    onClick={function startExport() {
                      void exportChart(format);
                    }}
                  >
                    <DownloadIcon aria-hidden="true" />
                    {format === "svg" ? messages["Download SVG"] : messages["Download PNG"]}
                  </button>
                );
              })}
            </span>
          </div>
          <div
            ref={surfaceRef}
            className={cn(
              "flex flex-col gap-3 rounded-ios-xl bg-ios-grouped-cell p-4",
              chartPaletteClassName,
            )}
          >
            {legendItems.length >= 2 ? <ChartLegend items={legendItems} /> : null}
            <div ref={elementRef} className="min-w-0 overflow-x-auto">
              {data.kind === "empty" ? (
                <Text className="py-10 text-center text-ios-subheadline text-ios-secondary-label">
                  {messages["Choose a column with numbers to chart."]}
                </Text>
              ) : null}
              {data.kind === "categorical" && type === "pie" ? (
                <PieChart
                  slices={pieSlices}
                  isDonut={isDonut}
                  label={chartLabel}
                  width={chartWidth}
                  svgRef={svgRef}
                  formatValue={formatValue}
                  formatPercent={formatPercent}
                />
              ) : null}
              {data.kind === "categorical" && type !== "pie" ? (
                <CategoricalChart
                  categories={data.categories.map(nameCategory)}
                  series={data.series}
                  layout={categoricalLayout}
                  label={chartLabel}
                  width={chartWidth}
                  svgRef={svgRef}
                  formatValue={formatValue}
                  formatTick={formatTick}
                />
              ) : null}
              {data.kind === "histogram" ? (
                <CategoricalChart
                  categories={data.bins.map(function toCategory(bin) {
                    return `${formatTick(bin.start)}–${formatTick(bin.end)}`;
                  })}
                  series={[
                    {
                      colorIndex: yColumns[0] ?? 0,
                      name: data.name,
                      values: data.bins.map(function readCount(bin) {
                        return bin.count;
                      }),
                    },
                  ]}
                  layout="grouped"
                  touching
                  label={chartLabel}
                  width={chartWidth}
                  svgRef={svgRef}
                  formatValue={formatValue}
                  formatTick={formatTick}
                />
              ) : null}
              {data.kind === "scatter" ? (
                <ScatterChart
                  series={data.series}
                  xName={headers[xColumn] ?? ""}
                  label={chartLabel}
                  width={chartWidth}
                  svgRef={svgRef}
                  formatX={formatX}
                  formatY={formatTick}
                />
              ) : null}
            </div>
          </div>
          {data.kind === "categorical" && data.truncated ? (
            <Text className="px-5 text-ios-footnote text-ios-secondary-label">
              {formatMessage(messages["Only the first {count} categories are shown."], {
                count: data.categories.length,
              })}
            </Text>
          ) : null}
          {table.rows.length > 0 ? (
            <ChartDataTable
              heading={messages["Data Table"]}
              columns={table.columns}
              rows={table.rows}
            />
          ) : null}
        </section>
      ) : null}
    </div>
  );
}
