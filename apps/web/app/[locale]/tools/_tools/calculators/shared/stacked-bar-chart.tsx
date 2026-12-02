import { ChartFrame } from "./chart-frame";
import { chartTones, type ChartTone } from "./chart-tones";

interface StackedBarSeries {
  label: string;
  tone: ChartTone;
  values: readonly number[];
}

interface StackedBarChartProps {
  categories: readonly string[];
  formatValue: (value: number) => string;
  heading: string;
  series: readonly StackedBarSeries[];
}

const slotWidth = 10;

/** Stacked columns, one per category, with a hover tooltip per column. */
export function StackedBarChart({
  categories,
  formatValue,
  heading,
  series,
}: StackedBarChartProps) {
  const totals = categories.map(function sumCategory(_category, index) {
    return series.reduce(function addValue(sum, item) {
      return sum + Math.max(0, item.values[index] ?? 0);
    }, 0);
  });
  const maxTotal = Math.max(...totals, 0) || 1;
  const barWidth = categories.length > 40 ? slotWidth : slotWidth * 0.7;

  return (
    <ChartFrame
      heading={heading}
      categories={categories}
      legend={series}
      maxLabel={formatValue(maxTotal)}
      midLabel={formatValue(maxTotal / 2)}
      minLabel={formatValue(0)}
    >
      <svg
        role="img"
        aria-label={heading}
        viewBox={`0 0 ${categories.length * slotWidth} 100`}
        preserveAspectRatio="none"
        className="absolute inset-0 size-full overflow-visible"
      >
        {categories.map(function renderColumn(category, index) {
          const x = index * slotWidth + (slotWidth - barWidth) / 2;
          let stackTop = 100;
          return (
            <g key={category}>
              <title>
                {[
                  category,
                  ...series.map(function describeSeries(item) {
                    return `${item.label}: ${formatValue(item.values[index] ?? 0)}`;
                  }),
                ].join("\n")}
              </title>
              <rect
                x={index * slotWidth}
                y={0}
                width={slotWidth}
                height={100}
                className="fill-transparent"
              />
              {series.map(function renderSegment(item) {
                const height = (Math.max(0, item.values[index] ?? 0) / maxTotal) * 100;
                stackTop -= height;
                return (
                  <rect
                    key={item.label}
                    x={x}
                    y={stackTop}
                    width={barWidth}
                    height={height}
                    vectorEffect="non-scaling-stroke"
                    strokeWidth={1}
                    className={`${chartTones[item.tone].fill} stroke-ios-grouped-cell`}
                  />
                );
              })}
            </g>
          );
        })}
      </svg>
    </ChartFrame>
  );
}
