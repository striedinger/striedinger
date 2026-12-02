import { Text } from "@workspace/ui/components/text";

import type { HistogramBin } from "../shared/describe-numbers";

import { formatMessage } from "../../../../../../components/tools/tool-messages";

interface StatisticsHistogramProps {
  bins: readonly HistogramBin[];
  /** `{count}`, `{start}`, and `{end}` describe one bar. */
  binLabel: string;
  formatValue: (value: number) => string;
  label: string;
}

const chartWidth = 600;
const chartHeight = 140;
const barGap = 2;
const cornerRadius = 4;

function describeBarPath(x: number, width: number, height: number) {
  const radius = Math.min(cornerRadius, width / 2, height);
  const top = chartHeight - height;
  return [
    `M${x},${chartHeight}`,
    `V${top + radius}`,
    `Q${x},${top} ${x + radius},${top}`,
    `H${x + width - radius}`,
    `Q${x + width},${top} ${x + width},${top + radius}`,
    `V${chartHeight}`,
    "Z",
  ].join(" ");
}

/** A list row holding a small histogram of a list of numbers, with each bar's range and count on hover. */
export function StatisticsHistogram({
  bins,
  binLabel,
  formatValue,
  label,
}: StatisticsHistogramProps) {
  const highest = Math.max(
    1,
    ...bins.map(function readCount(bin) {
      return bin.count;
    }),
  );
  const slot = chartWidth / Math.max(1, bins.length);
  const [first] = bins;
  const last = bins.at(-1);

  return (
    <li className="flex flex-col gap-1.5 p-4">
      <svg
        role="img"
        aria-label={label}
        viewBox={`0 0 ${chartWidth} ${chartHeight}`}
        className="h-auto w-full overflow-visible text-ios-tint"
      >
        <line
          x1={0}
          x2={chartWidth}
          y1={chartHeight}
          y2={chartHeight}
          className="stroke-ios-separator"
          strokeWidth={1}
        />
        {bins.map(function renderBar(bin, index) {
          const height = bin.count ? Math.max(2, (bin.count / highest) * chartHeight) : 0;
          const description = formatMessage(binLabel, {
            count: bin.count,
            start: formatValue(bin.start),
            end: formatValue(bin.end),
          });
          return (
            <g key={bin.start}>
              <title>{description}</title>
              <rect x={index * slot} y={0} width={slot} height={chartHeight} fill="transparent" />
              {height > 0 ? (
                <path
                  d={describeBarPath(index * slot + barGap / 2, Math.max(1, slot - barGap), height)}
                  fill="currentColor"
                />
              ) : null}
            </g>
          );
        })}
      </svg>
      {first && last ? (
        <div aria-hidden="true" className="flex justify-between gap-3">
          <Text as="span" className="text-ios-caption1 text-ios-secondary-label tabular-nums">
            {formatValue(first.start)}
          </Text>
          <Text as="span" className="text-ios-caption1 text-ios-secondary-label tabular-nums">
            {formatValue(last.end)}
          </Text>
        </div>
      ) : null}
    </li>
  );
}
