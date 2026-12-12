"use client";
import type * as React from "react";
import type { Ref } from "react";

import { useState } from "react";

import type { ChartSeries } from "./build-chart-data";

import { occurrenceKey, hasText } from "../../../../../../lib/values";
import { getNiceTicks } from "./build-chart-data";
import { describeBar, scaleLinear, truncateLabel } from "./chart-geometry";
import { chartSurfaceColor, getSeriesColor } from "./chart-palette";
import { ChartTooltip } from "./chart-tooltip";

export type CategoricalLayout = "area" | "grouped" | "horizontal" | "line" | "stacked";

interface CategoricalChartProps {
  readonly categories: readonly string[];
  readonly formatTick: (value: number) => string;
  readonly formatValue: (value: number) => string;
  readonly label: string;
  readonly layout: CategoricalLayout;
  readonly series: readonly ChartSeries[];
  readonly svgRef: Ref<SVGSVGElement>;
  readonly touching?: boolean;
  readonly width: number;
}

interface BarSegment {
  readonly end: number;
  isLast: boolean;
  readonly start: number;
}

const verticalHeight = 320;
const margin = { top: 16, right: 16, bottom: 44, left: 56 };
const horizontalLabelWidth = 128;
const maximumBarThickness = 24;
const barGap = 2;

function computeStacks(series: readonly Readonly<ChartSeries>[], categoryCount: number) {
  return Array.from({ length: categoryCount }, function stackCategory(_, categoryIndex) {
    let positive = 0;
    let negative = 0;
    const segments: BarSegment[] = series.map(function stackSeries(item) {
      const value = item.values[categoryIndex] ?? 0;
      if (value >= 0) {
        const segment = { start: positive, end: positive + value, isLast: false };
        positive += value;
        return segment;
      }
      const segment = { start: negative, end: negative + value, isLast: false };
      negative += value;
      return segment;
    });
    const lastPositive = segments.findLastIndex(function isPositive<SegmentType extends BarSegment>(
      segment: Readonly<SegmentType>,
    ) {
      return segment.end > segment.start;
    });
    const lastNegative = segments.findLastIndex(function isNegative<SegmentType extends BarSegment>(
      segment: Readonly<SegmentType>,
    ) {
      return segment.end < segment.start;
    });
    for (const [index, segment] of segments.entries()) {
      segment.isLast = index === lastPositive || index === lastNegative;
    }
    return segments;
  });
}

export function CategoricalChart<Props extends CategoricalChartProps>({
  categories,
  formatTick,
  formatValue,
  label,
  layout,
  series,
  svgRef,
  touching = false,
  width,
}: Readonly<Props>): React.JSX.Element {
  const [activeIndex, setActiveIndex] = useState<number | undefined>();

  function clearActive() {
    setActiveIndex(undefined);
  }
  const isHorizontal = layout === "horizontal";
  const isStacked = layout === "stacked";
  const isBar = layout === "grouped" || layout === "stacked" || isHorizontal;
  const count = categories.length;
  const nextKey = occurrenceKey();
  const categoryKeys = categories.map(function categoryKey(category) {
    return nextKey(category);
  });
  const rowBand = Math.max(28, series.length * 14 + 10);
  const height = isHorizontal ? margin.top + margin.bottom + count * rowBand : verticalHeight;
  const left = isHorizontal ? horizontalLabelWidth : margin.left;
  const plotLeft = left;
  const plotRight = width - margin.right;
  const plotTop = margin.top;
  const plotBottom = height - margin.bottom;
  const stacks = isStacked ? computeStacks(series, count) : [];

  let minimum = 0;
  let maximum = 0;
  if (isStacked) {
    for (const stack of stacks) {
      for (const segment of stack) {
        minimum = Math.min(minimum, segment.end);
        maximum = Math.max(maximum, segment.end);
      }
    }
  } else {
    for (const item of series) {
      for (const value of item.values) {
        minimum = Math.min(minimum, value);
        maximum = Math.max(maximum, value);
      }
    }
  }
  const ticks = getNiceTicks(
    minimum,
    maximum,
    isHorizontal ? Math.max(2, Math.floor((plotRight - plotLeft) / 90)) : 5,
  );
  const domain: [number, number] = [ticks[0] ?? 0, ticks.at(-1) ?? 1];
  const valueScale = isHorizontal
    ? scaleLinear(domain, [plotLeft, plotRight])
    : scaleLinear(domain, [plotBottom, plotTop]);
  const bandSize = isHorizontal
    ? (plotBottom - plotTop) / Math.max(1, count)
    : (plotRight - plotLeft) / Math.max(1, count);
  const bandOrigin = isHorizontal ? plotTop : plotLeft;
  const groupThickness = touching ? bandSize : bandSize * 0.8;
  const barThickness = Math.max(
    1,
    isStacked || touching
      ? Math.min(touching ? bandSize - barGap : maximumBarThickness, groupThickness)
      : Math.min(
          maximumBarThickness,
          (groupThickness - barGap * (series.length - 1)) / Math.max(1, series.length),
        ),
  );
  const zero = valueScale(0);
  const labelEvery = isHorizontal
    ? 1
    : Math.max(1, Math.ceil((count * 72) / Math.max(1, plotRight - plotLeft)));
  const labelCharacters = isHorizontal ? 16 : Math.max(4, Math.floor((bandSize * labelEvery) / 7));

  function bandCenter(index: number) {
    return bandOrigin + bandSize * (index + 0.5);
  }

  function describeCategory(index: number) {
    return `${categories[index] ?? ""}: ${series
      .map(function describeSeries<ItemType extends ChartSeries>(item: Readonly<ItemType>) {
        return `${item.name} ${formatValue(item.values[index] ?? 0)}`;
      })
      .join(", ")}`;
  }

  function renderBars() {
    return series.map(function renderSeriesBars<ItemType extends ChartSeries>(
      item: Readonly<ItemType>,
      seriesIndex: number,
    ) {
      const color = getSeriesColor(item.colorIndex);
      return (
        <g key={item.name} fill={color}>
          {item.values.map(function renderBar(value, categoryIndex) {
            const segment = isStacked
              ? stacks[categoryIndex]?.[seriesIndex]
              : { start: 0, end: value, isLast: true };
            if (!segment || segment.end === segment.start) return null;
            const groupStart =
              bandCenter(categoryIndex) -
              (isStacked || touching
                ? barThickness
                : barThickness * series.length + barGap * (series.length - 1)) /
                2;
            const bandStart =
              isStacked || touching
                ? groupStart
                : groupStart + seriesIndex * (barThickness + barGap);
            const direction = segment.end >= segment.start ? 1 : -1;
            const pixelDirection = isHorizontal ? direction : -direction;
            const base =
              valueScale(segment.start) +
              (isStacked && segment.start !== 0 ? pixelDirection * barGap : 0);
            const end = valueScale(segment.end);
            return (
              <path
                key={categoryKeys[categoryIndex]}
                d={describeBar(
                  isHorizontal ? "horizontal" : "vertical",
                  bandStart,
                  barThickness,
                  base,
                  end,
                  segment.isLast,
                )}
                opacity={activeIndex === undefined || activeIndex === categoryIndex ? 1 : 0.55}
              />
            );
          })}
        </g>
      );
    });
  }

  function renderLines() {
    return series.map(function renderSeriesLine<ItemType extends ChartSeries>(
      item: Readonly<ItemType>,
    ) {
      const color = getSeriesColor(item.colorIndex);
      const points = item.values.map(function toPoint(value, index) {
        return [bandCenter(index), valueScale(value)] as const;
      });
      const line = points
        .map(function toCommand([x, y], index) {
          return `${index === 0 ? "M" : "L"}${x},${y}`;
        })
        .join(" ");
      const [firstPoint] = points;
      const lastPoint = points.at(-1);
      const area =
        layout === "area" && firstPoint && lastPoint
          ? `${line} L${lastPoint[0]},${zero} L${firstPoint[0]},${zero} Z`
          : undefined;
      const showsMarkers = count <= 40;
      return (
        <g key={item.name}>
          {hasText(area) ? <path d={area} fill={color} fillOpacity={0.1} /> : null}
          <path
            d={line}
            fill="none"
            stroke={color}
            strokeWidth={2}
            strokeLinejoin="round"
            strokeLinecap="round"
          />
          {points.map(function renderMarker([x, y], index) {
            if (!showsMarkers && activeIndex !== index) return null;
            return (
              <circle
                key={categoryKeys[index]}
                cx={x}
                cy={y}
                r={activeIndex === index ? 5 : 4}
                fill={color}
                stroke={chartSurfaceColor}
                strokeWidth={2}
              />
            );
          })}
        </g>
      );
    });
  }

  const activeCenter = activeIndex === undefined ? undefined : bandCenter(activeIndex);

  return (
    <div className="relative">
      <svg
        ref={svgRef}
        width={width}
        height={height}
        viewBox={`0 0 ${width} ${height}`}

        aria-label={label}
        className="block overflow-visible font-sans text-ios-caption2"
        onPointerLeave={clearActive}
      >
        {ticks.map(function renderTick(tick) {
          const position = valueScale(tick);
          return (
            <g key={tick}>
              {isHorizontal ? (
                <line
                  x1={position}
                  x2={position}
                  y1={plotTop}
                  y2={plotBottom}
                  className="stroke-ios-separator"
                  strokeWidth={1}
                />
              ) : (
                <line
                  x1={plotLeft}
                  x2={plotRight}
                  y1={position}
                  y2={position}
                  className="stroke-ios-separator"
                  strokeWidth={1}
                />
              )}
              <text
                x={isHorizontal ? position : plotLeft - 8}
                y={isHorizontal ? plotBottom + 18 : position}
                textAnchor={isHorizontal ? "middle" : "end"}
                dominantBaseline={isHorizontal ? "auto" : "middle"}
                className="fill-ios-secondary-label"
              >
                {formatTick(tick)}
              </text>
            </g>
          );
        })}
        {isHorizontal ? (
          <line
            x1={zero}
            x2={zero}
            y1={plotTop}
            y2={plotBottom}
            className="stroke-ios-tertiary-label"
            strokeWidth={1}
          />
        ) : (
          <line
            x1={plotLeft}
            x2={plotRight}
            y1={zero}
            y2={zero}
            className="stroke-ios-tertiary-label"
            strokeWidth={1}
          />
        )}
        {categories.map(function renderCategoryLabel(category, index) {
          if (index % labelEvery !== 0) return null;
          const center = bandCenter(index);
          return (
            <text
              key={categoryKeys[index]}
              x={isHorizontal ? plotLeft - 8 : center}
              y={isHorizontal ? center : plotBottom + 18}
              textAnchor={isHorizontal ? "end" : "middle"}
              dominantBaseline={isHorizontal ? "middle" : "auto"}
              className="fill-ios-secondary-label"
            >
              {truncateLabel(category, labelCharacters)}
            </text>
          );
        })}
        {activeCenter !== undefined && !isBar ? (
          <line
            x1={activeCenter}
            x2={activeCenter}
            y1={plotTop}
            y2={plotBottom}
            className="stroke-ios-tertiary-label"
            strokeWidth={1}
          />
        ) : null}
        {isBar ? renderBars() : renderLines()}
        {categories.map(function renderHitArea(_, index) {
          const start = bandOrigin + bandSize * index;
          return (
            <rect
              key={categoryKeys[index]}
              x={isHorizontal ? plotLeft : start}
              y={isHorizontal ? start : plotTop}
              width={isHorizontal ? plotRight - plotLeft : bandSize}
              height={isHorizontal ? bandSize : plotBottom - plotTop}
              fill="transparent"
              tabIndex={count <= 100 ? 0 : -1}

              aria-label={describeCategory(index)}
              className="outline-none focus-visible:stroke-ios-tint"
              strokeWidth={2}
              onPointerEnter={function activate() {
                setActiveIndex(index);
              }}
              onFocus={function activate() {
                setActiveIndex(index);
              }}
              onBlur={clearActive}
            />
          );
        })}
      </svg>
      {activeIndex !== undefined && activeCenter !== undefined ? (
        <ChartTooltip
          containerWidth={width}
          x={isHorizontal ? plotLeft + (plotRight - plotLeft) / 2 : activeCenter}
          y={isHorizontal ? activeCenter + bandSize / 2 : plotTop}
          title={categories[activeIndex] ?? ""}
          rows={series.map(function toRow<ItemType extends ChartSeries>(item: Readonly<ItemType>) {
            return {
              color: getSeriesColor(item.colorIndex),
              name: item.name,
              value: formatValue(item.values[activeIndex] ?? 0),
            };
          })}
        />
      ) : null}
    </div>
  );
}
