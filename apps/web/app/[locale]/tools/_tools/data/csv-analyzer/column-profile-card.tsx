import type * as React from "react";

import { Text } from "@workspace/ui/components/text";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { CellKind } from "../shared/infer-cell-value";
import type { CsvAnalyzerMessageKey } from "./csv-analyzer-messages";
import type { ColumnProfile } from "./profile-table";

import { IosListSection } from "../../../../../../components/ios/ios-list-section";
import { IosValueRow } from "../../../../../../components/ios/ios-value-row";
import { getDateTimeFormat, getNumberFormat } from "../../../../../../lib/intl-cache";

interface ColumnProfileCardProps {
  readonly locale: string;
  readonly messages: ToolMessages<CsvAnalyzerMessageKey>;
  readonly name: string;
  readonly profile: ColumnProfile;
  readonly rowCount: number;
}

const kindLabelKeys = {
  boolean: "Boolean",
  date: "Date",
  empty: "Empty",
  integer: "Integer",
  number: "Decimal",
  string: "Text",
} as const satisfies Record<CellKind, CsvAnalyzerMessageKey>;

export function ColumnProfileCard<Props extends ColumnProfileCardProps>({
  locale,
  messages,
  name,
  profile,
  rowCount,
}: Readonly<Props>): React.JSX.Element {
  const numberFormat = getNumberFormat(locale, { maximumFractionDigits: 4 });
  const percentFormat = getNumberFormat(locale, { style: "percent", maximumFractionDigits: 1 });
  const dateFormat = getDateTimeFormat(locale, { dateStyle: "medium", timeZone: "UTC" });
  const missingShare = rowCount ? profile.missingCount / rowCount : 0;
  const [topValue] = profile.topValues;
  const topCount = topValue?.count ?? 0;
  const { numeric } = profile;

  return (
    <IosListSection
      className="px-0"
      header={
        <span className="flex items-baseline justify-between gap-3">
          <span className="truncate text-ios-label">{name}</span>
          <span className="shrink-0 font-normal">{messages[kindLabelKeys[profile.kind]]}</span>
        </span>
      }
    >
      <IosValueRow label={messages.Filled} value={numberFormat.format(profile.filledCount)} />
      <IosValueRow
        label={messages.Missing}
        value={`${numberFormat.format(profile.missingCount)} (${percentFormat.format(missingShare)})`}
        status={profile.missingCount > 0 ? "warning" : undefined}
      />
      <IosValueRow
        label={messages["Unique values"]}
        value={numberFormat.format(profile.uniqueCount)}
      />
      {numeric ? (
        <>
          <IosValueRow label={messages.Minimum} value={numberFormat.format(numeric.min)} />
          <IosValueRow
            label={messages["Lower quartile (Q1)"]}
            value={numberFormat.format(numeric.q1)}
          />
          <IosValueRow label={messages.Median} value={numberFormat.format(numeric.median)} />
          <IosValueRow label={messages.Mean} value={numberFormat.format(numeric.mean)} />
          <IosValueRow
            label={messages["Upper quartile (Q3)"]}
            value={numberFormat.format(numeric.q3)}
          />
          <IosValueRow label={messages.Maximum} value={numberFormat.format(numeric.max)} />
          <IosValueRow
            label={messages["Standard deviation"]}
            value={numberFormat.format(numeric.standardDeviation)}
          />
          <IosValueRow label={messages.Sum} value={numberFormat.format(numeric.sum)} />
          <IosValueRow
            label={messages["Outliers beyond 1.5 × IQR"]}
            status={numeric.outlierCount > 0 ? "warning" : undefined}
            value={
              numeric.outlierCount > 0
                ? `${numberFormat.format(numeric.outlierCount)}: ${numeric.outlierExamples
                    .map(function formatOutlier(value) {
                      return numberFormat.format(value);
                    })
                    .join(", ")}${numeric.outlierCount > numeric.outlierExamples.length ? "…" : ""}`
                : numberFormat.format(0)
            }
          />
        </>
      ) : null}
      {profile.dateRange ? (
        <>
          <IosValueRow
            label={messages.Earliest}
            value={dateFormat.format(new Date(profile.dateRange.min))}
          />
          <IosValueRow
            label={messages.Latest}
            value={dateFormat.format(new Date(profile.dateRange.max))}
          />
        </>
      ) : null}
      {profile.kind === "string" ? (
        <>
          <IosValueRow label={messages.Shortest} value={numberFormat.format(profile.lengths.min)} />
          <IosValueRow label={messages.Longest} value={numberFormat.format(profile.lengths.max)} />
          <IosValueRow
            label={messages["Average length"]}
            value={numberFormat.format(profile.lengths.mean)}
          />
        </>
      ) : null}
      {profile.topValues.length > 0 ? (
        <li className="flex flex-col gap-2 px-4 py-3">
          <Text as="span" className="text-ios-footnote font-semibold text-ios-secondary-label">
            {messages["Most common values"]}
          </Text>
          <ul className="m-0 flex list-none flex-col gap-1.5 p-0">
            {profile.topValues.map(function renderTopValue(entry) {
              return (
                <li key={entry.value} className="flex flex-col gap-0.5">
                  <span className="flex items-baseline justify-between gap-3 text-ios-subheadline">
                    <span className="truncate text-ios-label">{entry.value}</span>
                    <span className="shrink-0 text-ios-secondary-label tabular-nums">
                      {numberFormat.format(entry.count)}
                    </span>
                  </span>
                  <span
                    aria-hidden="true"
                    className="h-1.5 overflow-hidden rounded-full bg-ios-fill"
                  >
                    <span
                      className="block h-full rounded-full bg-ios-tint"
                      style={{ width: `${topCount ? (entry.count / topCount) * 100 : 0}%` }}
                    />
                  </span>
                </li>
              );
            })}
          </ul>
        </li>
      ) : null}
    </IosListSection>
  );
}
