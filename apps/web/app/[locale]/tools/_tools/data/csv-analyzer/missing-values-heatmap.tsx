import { Text } from "@workspace/ui/components/text";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { CsvAnalyzerMessageKey } from "./csv-analyzer-messages";

import { formatMessage } from "../../../../../../components/tools/tool-messages";
import { getNumberFormat } from "../../../../../../lib/intl-cache";

interface HeatmapColumn {
  missingByBin: readonly number[];
  missingShare: number;
  name: string;
}

interface MissingValuesHeatmapProps {
  columns: readonly HeatmapColumn[];
  locale: string;
  messages: ToolMessages<CsvAnalyzerMessageKey>;
}

/**
 * One strip per column, one square per band of rows, shaded by the share of missing cells in
 * that band, so gaps that cluster in part of a file stand out.
 */
export function MissingValuesHeatmap({ columns, locale, messages }: MissingValuesHeatmapProps) {
  const percentFormat = getNumberFormat(locale, { style: "percent", maximumFractionDigits: 1 });

  return (
    <section className="flex flex-col">
      <Text
        as="h2"
        className="px-5 pt-4 pb-1.5 text-ios-subheadline font-semibold text-ios-secondary-label"
      >
        {messages["Missing values by row position"]}
      </Text>
      <ul className="m-0 flex list-none flex-col gap-1.5 rounded-ios-xl bg-ios-grouped-cell p-4">
        {columns.map(function renderColumn(column, columnIndex) {
          const description = formatMessage(messages["{name}: {percent} missing"], {
            name: column.name,
            percent: percentFormat.format(column.missingShare),
          });
          return (
            <li
              // oxlint-disable-next-line react/no-array-index-key -- column names can repeat, and columns never reorder
              key={columnIndex}
              className="grid grid-cols-[minmax(0,8rem)_1fr_auto] items-center gap-3"
            >
              <Text as="span" className="truncate text-ios-footnote text-ios-label">
                {column.name}
              </Text>
              <span
                role="img"
                aria-label={description}
                title={description}
                className="flex h-4 gap-px"
              >
                {column.missingByBin.map(function renderBin(share, bin) {
                  return (
                    <span
                      // oxlint-disable-next-line react/no-array-index-key -- bins are fixed positions along the rows
                      key={bin}
                      className={
                        share > 0
                          ? "flex-1 rounded-xs bg-ios-tint"
                          : "flex-1 rounded-xs bg-ios-fill"
                      }
                      style={share > 0 ? { opacity: 0.25 + share * 0.75 } : undefined}
                    />
                  );
                })}
              </span>
              <Text
                as="span"
                aria-hidden="true"
                className="w-12 text-right text-ios-footnote text-ios-secondary-label tabular-nums"
              >
                {percentFormat.format(column.missingShare)}
              </Text>
            </li>
          );
        })}
      </ul>
      <Text className="px-5 pt-2 text-ios-footnote text-ios-secondary-label">
        {
          messages[
            "Each square covers a band of rows from top to bottom; darker squares have more missing values."
          ]
        }
      </Text>
    </section>
  );
}
