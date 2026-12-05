import { ChartFrame } from "./chart-frame";
import { chartTones, type ChartTone } from "./chart-tones";

interface LineChartProps {
  categories: readonly string[];
  formatValue: (value: number) => string;
  heading: string;
  tone?: ChartTone;
  values: readonly number[];
}

/** A single series as a line over a soft area, with a hover tooltip per point. */
export function LineChart({
  categories,
  formatValue,
  heading,
  tone = "blue",
  values,
}: LineChartProps) {
  const maxValue = Math.max(...values, 0) || 1;
  const lastIndex = Math.max(values.length - 1, 1);
  const points = values.map(function toPoint(value, index) {
    return `${(index / lastIndex) * 100},${100 - (Math.max(0, value) / maxValue) * 100}`;
  });
  const linePath = `M${points.join("L")}`;
  const areaPath = `${linePath}L100,100L0,100Z`;
  const columnWidth = 100 / values.length;

  return (
    <ChartFrame
      heading={heading}
      categories={categories}
      legend={[{ label: heading, tone }]}
      maxLabel={formatValue(maxValue)}
      midLabel={formatValue(maxValue / 2)}
      minLabel={formatValue(0)}
    >
      <svg
        role="img"
        aria-label={heading}
        viewBox="0 0 100 100"
        preserveAspectRatio="none"
        className="absolute inset-0 size-full overflow-visible"
      >
        <path d={areaPath} className={`${chartTones[tone].fill} opacity-15`} />
        <path
          d={linePath}
          fill="none"
          strokeWidth={2}
          strokeLinejoin="round"
          vectorEffect="non-scaling-stroke"
          className={chartTones[tone].stroke}
        />
        {values.map(function renderHoverColumn(value, index) {
          return (
            <rect
              key={categories[index] ?? index}
              x={(index / lastIndex) * 100 - columnWidth / 2}
              y={0}
              width={columnWidth}
              height={100}
              className="fill-transparent"
            >
              <title>{`${categories[index] ?? ""}: ${formatValue(value)}`}</title>
            </rect>
          );
        })}
      </svg>
    </ChartFrame>
  );
}
