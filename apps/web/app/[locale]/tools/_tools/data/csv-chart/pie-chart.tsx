"use client";
import type * as React from "react";
import type { Ref } from "react";

import { useState } from "react";

import { chartSurfaceColor } from "./chart-palette";
import { ChartTooltip } from "./chart-tooltip";

export interface PieSlice {
  readonly color: string;
  readonly name: string;
  readonly value: number;
}

interface PieChartProps {
  readonly formatPercent: (share: number) => string;
  readonly formatValue: (value: number) => string;
  readonly isDonut: boolean;
  readonly label: string;
  readonly slices: readonly PieSlice[];
  readonly svgRef: Ref<SVGSVGElement>;
  readonly width: number;
}

const height = 320;

function polarPoint(centerX: number, centerY: number, radius: number, angle: number) {
  return [centerX + radius * Math.sin(angle), centerY - radius * Math.cos(angle)] as const;
}

function describeSlice(
  centerX: number,
  centerY: number,
  outerRadius: number,
  innerRadius: number,
  startAngle: number,
  endAngle: number,
) {
  const sweep = Math.min(endAngle - startAngle, Math.PI * 2 - 0.0001);
  const end = startAngle + sweep;
  const largeArc = sweep > Math.PI ? 1 : 0;
  const [outerStartX, outerStartY] = polarPoint(centerX, centerY, outerRadius, startAngle);
  const [outerEndX, outerEndY] = polarPoint(centerX, centerY, outerRadius, end);
  if (innerRadius <= 0) {
    return `M${centerX},${centerY} L${outerStartX},${outerStartY} A${outerRadius},${outerRadius} 0 ${largeArc} 1 ${outerEndX},${outerEndY} Z`;
  }
  const [innerEndX, innerEndY] = polarPoint(centerX, centerY, innerRadius, end);
  const [innerStartX, innerStartY] = polarPoint(centerX, centerY, innerRadius, startAngle);
  return `M${outerStartX},${outerStartY} A${outerRadius},${outerRadius} 0 ${largeArc} 1 ${outerEndX},${outerEndY} L${innerEndX},${innerEndY} A${innerRadius},${innerRadius} 0 ${largeArc} 0 ${innerStartX},${innerStartY} Z`;
}

function describeArcs(slices: readonly PieSlice[], total: number) {
  let angle = 0;
  return slices.map(function toArc(slice) {
    const share = total ? slice.value / total : 0;
    const start = angle;
    angle += share * Math.PI * 2;
    return { slice, share, start, end: angle };
  });
}

export function PieChart<Props extends PieChartProps>({
  formatPercent,
  formatValue,
  isDonut,
  label,
  slices,
  svgRef,
  width,
}: Readonly<Props>): React.JSX.Element {
  const [activeIndex, setActiveIndex] = useState<number | undefined>();

  function clearActive() {
    setActiveIndex(undefined);
  }
  const total = slices.reduce(function sum(accumulator, slice) {
    return accumulator + slice.value;
  }, 0);
  const radius = Math.min(width, height) / 2 - 8;
  const centerX = width / 2;
  const centerY = height / 2;
  const innerRadius = isDonut ? radius * 0.6 : 0;
  const arcs = describeArcs(slices, total);
  const activeArc = activeIndex === undefined ? undefined : arcs[activeIndex];
  const anchor = activeArc
    ? polarPoint(centerX, centerY, radius * 0.75, (activeArc.start + activeArc.end) / 2)
    : undefined;

  return (
    <div className="relative">
      <svg
        ref={svgRef}
        width={width}
        height={height}
        viewBox={`0 0 ${width} ${height}`}

        aria-label={label}
        className="block"
        onPointerLeave={clearActive}
      >
        {arcs.map(function renderSlice(
          arc: {
            readonly slice: PieSlice;
            readonly share: number;
            readonly start: number;
            readonly end: number;
          },
          index,
        ) {
          return (
            <path
              key={arc.slice.name}
              d={describeSlice(centerX, centerY, radius, innerRadius, arc.start, arc.end)}
              fill={arc.slice.color}
              stroke={chartSurfaceColor}
              strokeWidth={2}
              strokeLinejoin="round"
              opacity={activeIndex === undefined || activeIndex === index ? 1 : 0.55}
              tabIndex={0}

              aria-label={`${arc.slice.name}: ${formatValue(arc.slice.value)} (${formatPercent(arc.share)})`}
              className="outline-none"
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
      {activeArc && anchor ? (
        <ChartTooltip
          containerWidth={width}
          x={anchor[0]}
          y={anchor[1]}
          title={activeArc.slice.name}
          rows={[
            {
              color: activeArc.slice.color,
              name: formatPercent(activeArc.share),
              value: formatValue(activeArc.slice.value),
            },
          ]}
        />
      ) : null}
    </div>
  );
}
