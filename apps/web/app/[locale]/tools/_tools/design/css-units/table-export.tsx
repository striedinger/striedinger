"use client";
import type * as React from "react";

import { iosChipButtonClassName } from "../../../../../../components/ios/ios-button-styles";
import { ToolCopyButton } from "../../../../../../components/tools/tool-copy-button";
import { downloadText } from "../shared/download-text";
import { formatTable } from "./css-units";

export interface TableExportLabels {
  readonly copied: string;
  readonly copyCsv: string;
  readonly copyMarkdown: string;
  readonly downloadCsv: string;
}

interface TableExportProps {
  readonly caption: string;
  readonly fileName: string;
  readonly header: readonly string[];
  readonly labels: TableExportLabels;
  readonly rows: readonly (readonly string[])[];
}

export function TableExport({
  caption,
  fileName,
  header,
  labels,
  rows,
}: TableExportProps): React.JSX.Element {
  return (
    <div className="flex flex-col gap-2">
      <div className="max-h-96 overflow-auto rounded-ios-xl bg-ios-grouped-cell">
        <table className="w-full border-collapse text-left text-ios-subheadline tabular-nums">
          <caption className="sr-only">{caption}</caption>
          <thead className="sticky top-0 bg-ios-grouped-cell">
            <tr>
              {header.map(function renderHeader(cell) {
                return (
                  <th
                    key={cell}
                    scope="col"
                    className="px-4 py-2 text-ios-footnote font-semibold text-ios-secondary-label"
                  >
                    {cell}
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody>
            {rows.map(function renderRow(row) {
              return (
                <tr key={row.join("|")} className="border-t border-ios-separator">
                  {row.map(function renderCell(cell, index) {
                    return (
                      <td
                        key={header[index] ?? String(index)}
                        className="px-4 py-2 font-mono text-ios-label"
                      >
                        {cell}
                      </td>
                    );
                  })}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <div className="flex flex-wrap gap-2">
        <ToolCopyButton
          label={labels.copyCsv}
          copiedLabel={labels.copied}
          value={formatTable(header, rows, "csv")}
        />
        <ToolCopyButton
          label={labels.copyMarkdown}
          copiedLabel={labels.copied}
          value={formatTable(header, rows, "markdown")}
        />
        <button
          type="button"
          className={iosChipButtonClassName}
          onClick={function saveCsv() {
            downloadText(formatTable(header, rows, "csv"), `${fileName}.csv`, "text/csv");
          }}
        >
          {labels.downloadCsv}
        </button>
      </div>
    </div>
  );
}
