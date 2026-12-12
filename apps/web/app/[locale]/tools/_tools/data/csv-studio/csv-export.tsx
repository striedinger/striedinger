"use client";
import type * as React from "react";

import { useState } from "react";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { QuoteStyle } from "../shared/delimited-text";
import type { CsvStudioMessageKey } from "./csv-studio-messages";
import type { StudioTable } from "./table-operations";

import { IosListSection } from "../../../../../../components/ios/ios-list-section";
import { IosSwitchRow } from "../../../../../../components/ios/ios-switch-row";
import { ToolSelectRow } from "../../../../../../components/tools/tool-select-row";
import { DataOutputPane } from "../shared/data-output-pane";
import { writeDelimitedText } from "../shared/delimited-text";
import { getDelimiterOptions } from "../shared/delimiter-messages";
import { getOutputLabels } from "../shared/text-source-messages";

interface CsvExportProps {
  readonly fileName: string;
  readonly locale: string;
  readonly messages: ToolMessages<CsvStudioMessageKey>;
  readonly table: StudioTable;
}

type ExportFormat = "csv" | "json";
type ExportDelimiter = "\t" | "," | ";" | "|";

function readNames(table: StudioTable) {
  return table.columns.map(function readName(column) {
    return column.name;
  });
}

function writeJson(table: StudioTable, shape: "arrays" | "objects") {
  const names = readNames(table);
  const rows = table.rows.map(function toJsonRow(row) {
    if (shape === "arrays") return row.cells;
    return Object.fromEntries(
      names.map(function toEntry(name, index) {
        return [name, row.cells[index] ?? ""];
      }),
    );
  });
  return JSON.stringify(shape === "arrays" ? [names, ...rows] : rows, null, 2);
}

export function CsvExport({
  fileName,
  locale,
  messages,
  table,
}: CsvExportProps): React.JSX.Element {
  const [format, setFormat] = useState<ExportFormat>("csv");
  const [delimiter, setDelimiter] = useState<ExportDelimiter>(",");
  const [quoteStyle, setQuoteStyle] = useState<QuoteStyle>("minimal");
  const [lineEnding, setLineEnding] = useState<"\n" | "\r\n">("\n");
  const [includeBom, setIncludeBom] = useState(false);
  const [jsonShape, setJsonShape] = useState<"arrays" | "objects">("objects");

  const output =
    format === "json"
      ? writeJson(table, jsonShape)
      : `${includeBom ? "﻿" : ""}${writeDelimitedText(
          [
            readNames(table),
            ...table.rows.map(function readCells(row) {
              return row.cells;
            }),
          ],
          { delimiter, lineEnding, quoteStyle },
        )}${lineEnding}`;
  const extension = format === "json" ? "json" : delimiter === "\t" ? "tsv" : "csv";

  return (
    <div className="grid items-start gap-6 lg:grid-cols-2 lg:gap-5">
      <IosListSection className="px-0" header={messages.Export}>
        <ToolSelectRow
          label={messages.Format}
          value={format}
          options={[
            { value: "csv", label: "CSV" },
            { value: "json", label: "JSON" },
          ]}
          onChange={setFormat}
        />
        {format === "csv" ? (
          <>
            <ToolSelectRow
              label={messages.Delimiter}
              value={delimiter}
              options={getDelimiterOptions(messages, false).filter(function isDelimiter(option: {
                readonly value: "auto" | "," | ";" | "\t" | "|";
                readonly label: string;
              }): option is { readonly label: string; readonly value: ExportDelimiter } {
                return option.value !== "auto";
              })}
              onChange={setDelimiter}
            />
            <ToolSelectRow
              label={messages.Quoting}
              value={quoteStyle}
              options={[
                { value: "minimal", label: messages["Only when needed"] },
                { value: "all", label: messages["Every field"] },
              ]}
              onChange={setQuoteStyle}
            />
            <ToolSelectRow
              label={messages["Line endings"]}
              value={lineEnding}
              options={[
                { value: "\n", label: "LF (macOS, Linux)" },
                { value: "\r\n", label: "CRLF (Windows)" },
              ]}
              onChange={setLineEnding}
            />
            <IosSwitchRow
              label={messages["Byte order mark for Excel"]}
              checked={includeBom}
              onCheckedChange={setIncludeBom}
            />
          </>
        ) : (
          <ToolSelectRow
            label={messages["Rows as"]}
            value={jsonShape}
            options={[
              { value: "objects", label: messages.Objects },
              { value: "arrays", label: messages.Arrays },
            ]}
            onChange={setJsonShape}
          />
        )}
      </IosListSection>
      <DataOutputPane
        heading={messages.Export}
        value={output}
        locale={locale}
        fileName={`${fileName}.${extension}`}
        mimeType={format === "json" ? "application/json" : "text/csv"}
        labels={getOutputLabels(messages)}
      />
    </div>
  );
}
