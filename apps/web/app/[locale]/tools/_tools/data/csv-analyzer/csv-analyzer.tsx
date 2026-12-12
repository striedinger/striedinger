"use client";
import type * as React from "react";

import { useState } from "react";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { DelimiterChoice } from "../shared/delimited-text";
import type { CsvAnalyzerMessageKey } from "./csv-analyzer-messages";
import type { ColumnProfile, ProfileRequest, TableProfile } from "./profile-table";

import { iosChipButtonClassName } from "../../../../../../components/ios/ios-button-styles";
import { IosListSection } from "../../../../../../components/ios/ios-list-section";
import { IosSwitchRow } from "../../../../../../components/ios/ios-switch-row";
import { IosValueRow } from "../../../../../../components/ios/ios-value-row";
import { formatMessage } from "../../../../../../components/tools/tool-messages";
import { ToolSelectRow } from "../../../../../../components/tools/tool-select-row";
import { formatBytes } from "../../../../../../lib/format-bytes";
import { getNumberFormat } from "../../../../../../lib/intl-cache";
import { useDebouncedValue } from "../../../../../../lib/tools/use-debounced-value";
import { type ReadonlyValue, occurrenceKey } from "../../../../../../lib/values";
import { getDelimiterOptions } from "../shared/delimiter-messages";
import { maximumFileBytes, maximumTextCharacters } from "../shared/limits";
import { TableInspectionList } from "../shared/table-inspection-list";
import { getTextSourceLabels } from "../shared/text-source-messages";
import { TextSourcePane } from "../shared/text-source-pane";
import { useWorkerComputation } from "../shared/use-worker-computation";
import { ColumnProfileCard } from "./column-profile-card";
import { MissingValuesHeatmap } from "./missing-values-heatmap";

interface CsvAnalyzerProps {
  readonly locale: string;
  readonly messages: ToolMessages<CsvAnalyzerMessageKey>;
}

const sample = `city,country,population,area_km2,founded,mayor_email,metro
Lisbon,Portugal,545796,100.05,1147-01-01,mayor@example.pt,yes
Porto,Portugal,231800,41.42,,info@example.pt,yes
Madrid,Spain,3332035,604.3,0852-01-01,,yes
Bologna,Italy,392203,140.86,,contact@example.it,no
Reykjavik,Iceland,139875,273,0874-01-01,NA,no
Lyon,France,522250,47.87,,,yes
Zurich,Switzerland,421878,87.88,,info@example.ch,yes
Tokyo,Japan,13960000,2194,1457-01-01,,yes
Oslo,Norway,709037,454,1048-01-01,post@example.no,yes`;

const initialColumnLimit = 24;

function createAnalyzerWorker() {
  return new Worker(new URL("./csv-analyzer-worker.ts", import.meta.url), { type: "module" });
}

async function loadProfileTable() {
  return (await import("./profile-table")).profileTable;
}

export function CsvAnalyzer({ locale, messages }: CsvAnalyzerProps): React.JSX.Element {
  const [text, setText] = useState("");
  const [delimiter, setDelimiter] = useState<DelimiterChoice>("auto");
  const [hasHeader, setHasHeader] = useState(true);
  const [treatPlaceholdersAsMissing, setTreatPlaceholdersAsMissing] = useState(true);
  const [showsAllColumns, setShowsAllColumns] = useState(false);
  const debouncedText = useDebouncedValue(text, 300);
  const isTooLarge = debouncedText.length > maximumTextCharacters;
  const request: ProfileRequest | null =
    debouncedText.trim() && !isTooLarge
      ? { delimiter, hasHeader, treatPlaceholdersAsMissing, text: debouncedText }
      : null;
  const { failed, isPending, response } = useWorkerComputation<ProfileRequest, TableProfile>({
    createWorker: createAnalyzerWorker,
    loadFallback: loadProfileTable,
    request,
  });
  const profile = request ? response : undefined;
  const numberFormat = getNumberFormat(locale, {});
  const percentFormat = getNumberFormat(locale, { style: "percent", maximumFractionDigits: 1 });
  const columns =
    profile?.columns.map(function nameColumn<ColumnType extends ColumnProfile>(
      column: ReadonlyValue<ColumnType>,
      index: number,
    ) {
      return {
        profile: column,
        name:
          column.name === ""
            ? formatMessage(messages["Column {number}"], { number: index + 1 })
            : column.name,
        missingShare: profile.rowCount ? column.missingCount / profile.rowCount : 0,
      };
    }) ?? [];
  const shownColumns = showsAllColumns ? columns : columns.slice(0, initialColumnLimit);
  const cellCount = profile ? profile.rowCount * profile.columns.length : 0;

  const inputError = isTooLarge
    ? formatMessage(messages["The input is too large. The limit is {size}."], {
        size: formatBytes(maximumTextCharacters),
      })
    : failed
      ? messages["Something went wrong. Try again."]
      : undefined;

  const nextKey = occurrenceKey();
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
        <IosSwitchRow
          label={messages["Count placeholders like NA and null as missing"]}
          checked={treatPlaceholdersAsMissing}
          onCheckedChange={setTreatPlaceholdersAsMissing}
        />
      </IosListSection>
      {profile ? (
        <div
          aria-live="polite"
          aria-busy={isPending}
          className="flex flex-col gap-6 transition-opacity duration-200 aria-busy:opacity-60 motion-reduce:transition-none"
        >
          <IosListSection className="px-0" header={messages.Overview}>
            <IosValueRow label={messages.Rows} value={numberFormat.format(profile.rowCount)} />
            <IosValueRow
              label={messages.Columns}
              value={numberFormat.format(profile.columns.length)}
            />
            <IosValueRow
              label={messages["Missing cells"]}
              value={`${numberFormat.format(profile.missingCellCount)} (${percentFormat.format(
                cellCount ? profile.missingCellCount / cellCount : 0,
              )})`}
              status={profile.missingCellCount > 0 ? "warning" : undefined}
            />
            <IosValueRow
              label={messages["Duplicate rows"]}
              value={numberFormat.format(profile.duplicateRowCount)}
              status={profile.duplicateRowCount > 0 ? "warning" : undefined}
            />
          </IosListSection>
          <TableInspectionList
            inspection={profile.inspection}
            locale={locale}
            messages={messages}
          />
          {columns.length > 0 && profile.rowCount > 0 ? (
            <MissingValuesHeatmap
              columns={shownColumns.map(function toHeatmapColumn<
                ColumnType extends (typeof shownColumns)[number],
              >(column: Readonly<ColumnType>) {
                return {
                  name: column.name,
                  missingShare: column.missingShare,
                  missingByBin: column.profile.missingByBin,
                };
              })}
              locale={locale}
              messages={messages}
            />
          ) : null}
          <div className="grid items-start gap-6 md:grid-cols-2 md:gap-5 xl:grid-cols-3">
            {shownColumns.map(function renderColumn<
              ColumnType extends (typeof shownColumns)[number],
            >(column: Readonly<ColumnType>) {
              return (
                <ColumnProfileCard
                  key={nextKey(column.name)}
                  name={column.name}
                  profile={column.profile}
                  rowCount={profile.rowCount}
                  locale={locale}
                  messages={messages}
                />
              );
            })}
          </div>
          {columns.length > shownColumns.length ? (
            <button
              type="button"
              className={`${iosChipButtonClassName} self-center`}
              onClick={function showAllColumns() {
                setShowsAllColumns(true);
              }}
            >
              {formatMessage(messages["Show All {count} Columns"], {
                count: numberFormat.format(columns.length),
              })}
            </button>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
