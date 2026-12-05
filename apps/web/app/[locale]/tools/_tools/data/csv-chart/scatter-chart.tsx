"use client";

import type { PointerEvent, Ref } from "react";

import { useState } from "react";

import { getNiceTicks } from "./build-chart-data";
import { scaleLinear } from "./chart-geometry";
import { chartSurfaceColor, getSeriesColor } from "./chart-palette";
import { ChartTooltip } from "./chart-tooltip";

interface ScatterSeries {
  colorIndex: number;
  name: string;
  points: ReadonlyArray<{ label: string; x: number; y: number }>;
}

interface ScatterChartProps {
  formatX: (value: number) => string;
  formatY: (value: number) => string;
  label: string;
  series: readonly ScatterSeries[];
  svgRef: Ref<SVGSVGElement>;
  width: number;
  xName: string;
}

interface ActivePoint {
  pointIndex: number;
  seriesIndex: number;
}

const height = 360;
const margin = { top: 16, right: 20, bottom: 44, left: 56 };
const hoverRadius = 24;

function getExtent(values: readonly number[]): [number, number] {
  let minimum = Number.POSITIVE_INFINITY;
  let maximum = Number.NEGATIVE_INFINITY;
  for (const value of values) {
    minimum = Math.min(minimum, value);
    maximum = Math.max(maximum, value);
  }
  return Number.isFinite(minimum) ? [minimum, maximum] : [0, 1];
}

/** A scatter plot of up to three series, with the nearest point described on hover. */
export function ScatterChart({
  formatX,
  formatY,
  label,
  series,
  svgRef,
  width,
  xName,
}: ScatterChartProps) {
  const [active, setActive] = useState<ActivePoint | undefined>(undefined);
  const plotLeft = margin.left;
  const plotRight = width - margin.right;
  const plotTop = margin.top;
  const plotBottom = height - margin.bottom;
  const allPoints = series.flatMap(function readPoints(item) {
    return item.points;
  });
  const [xMinimum, xMaximum] = getExtent(
    allPoints.map(function readX(point) {
      return point.x;
    }),
  );
  const [yMinimum, yMaximum] = getExtent(
    allPoints.map(function readY(point) {
      return point.y;
    }),
  );
  const xPadding = xMaximum === xMinimum ? 1 : 0;
  const xTicks = getNiceTicks(
    xMinimum - xPadding,
    xMaximum + xPadding,
    Math.max(2, Math.floor((plotRight - plotLeft) / 100)),
  );
  const yTicks = getNiceTicks(Math.min(0, yMinimum), yMaximum, 5);
  const xScale = scaleLinear([xTicks[0] ?? 0, xTicks.at(-1) ?? 1], [plotLeft, plotRight]);
  const yScale = scaleLinear([yTicks[0] ?? 0, yTicks.at(-1) ?? 1], [plotBottom, plotTop]);

  function findNearest(event: PointerEvent<SVGSVGElement>) {
    const bounds = event.currentTarget.getBoundingClientRect();
    const pointerX = event.clientX - bounds.left;
    const pointerY = event.clientY - bounds.top;
    let nearest: ActivePoint | undefined;
    let nearestDistance = hoverRadius ** 2;
    for (const [seriesIndex, item] of series.entries()) {
      for (const [pointIndex, point] of item.points.entries()) {
        const distance = (xScale(point.x) - pointerX) ** 2 + (yScale(point.y) - pointerY) ** 2;
        if (distance < nearestDistance) {
          nearestDistance = distance;
          nearest = { seriesIndex, pointIndex };
        }
      }
    }
    setActive(nearest);
  }

  const activeSeries = active ? series[active.seriesIndex] : undefined;
  const activePoint = active ? activeSeries?.points[active.pointIndex] : undefined;

  return (
    <div className="relative">
      <svg
        ref={svgRef}
        width={width}
        height={height}
        viewBox={`0 0 ${width} ${height}`}
        role="img"
        aria-label={label}
        className="block overflow-visible font-sans text-ios-caption2"
        onPointerMove={findNearest}
        onPointerLeave={function clearActive() {
          setActive(undefined);
        }}
      >
        {yTicks.map(function renderYTick(tick) {
          const y = yScale(tick);
          return (
            <g key={tick}>
              <line
                x1={plotLeft}
                x2={plotRight}
                y1={y}
                y2={y}
                className="stroke-ios-separator"
                strokeWidth={1}
              />
              <text
                x={plotLeft - 8}
                y={y}
                textAnchor="end"
                dominantBaseline="middle"
                className="fill-ios-secondary-label"
              >
                {formatY(tick)}
              </text>
            </g>
          );
        })}
        {xTicks.map(function renderXTick(tick) {
          const x = xScale(tick);
          return (
            <text
              key={tick}
              x={x}
              y={plotBottom + 18}
              textAnchor="middle"
              className="fill-ios-secondary-label"
            >
              {formatX(tick)}
            </text>
          );
        })}
        <line
          x1={plotLeft}
          x2={plotRight}
          y1={plotBottom}
          y2={plotBottom}
          className="stroke-ios-tertiary-label"
          strokeWidth={1}
        />
        <text
          x={plotRight}
          y={plotBottom + 36}
          textAnchor="end"
          className="fill-ios-secondary-label"
        >
          {xName}
        </text>
        {series.map(function renderSeries(item) {
          const color = getSeriesColor(item.colorIndex);
          return (
            <g
              key={item.name}
              fill={color}
              fillOpacity={0.85}
              stroke={chartSurfaceColor}
              strokeWidth={2}
            >
              {item.points.map(function renderPoint(point, index) {
                return (
                  <circle
                    // oxlint-disable-next-line react/no-array-index-key -- points keep their row order
                    key={index}
                    cx={xScale(point.x)}
                    cy={yScale(point.y)}
                    r={4}
                  />
                );
              })}
            </g>
          );
        })}
        {activePoint && activeSeries ? (
          <circle
            cx={xScale(activePoint.x)}
            cy={yScale(activePoint.y)}
            r={6}
            fill={getSeriesColor(activeSeries.colorIndex)}
            stroke={chartSurfaceColor}
            strokeWidth={2}
          />
        ) : null}
      </svg>
      {activePoint && activeSeries ? (
        <ChartTooltip
          containerWidth={width}
          x={xScale(activePoint.x)}
          y={yScale(activePoint.y) - 24}
          title={activeSeries.name}
          rows={[
            {
              color: getSeriesColor(activeSeries.colorIndex),
              name: xName,
              value: activePoint.label || formatX(activePoint.x),
            },
            {
              color: getSeriesColor(activeSeries.colorIndex),
              name: activeSeries.name,
              value: formatY(activePoint.y),
            },
          ]}
        />
      ) : null}
    </div>
  );
}
