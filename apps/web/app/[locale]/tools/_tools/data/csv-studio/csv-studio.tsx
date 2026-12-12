"use client";
import type * as React from "react";

import { Text } from "@workspace/ui/components/text";
import { useState } from "react";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { DelimiterChoice } from "../shared/delimited-text";
import type { ParsedTable } from "../shared/parse-table-request";
import type { CsvStudioMessageKey } from "./csv-studio-messages";
import type {
  ColumnFilter,
  ColumnTarget,
  FilterMode,
  OperationResult,
  StudioTable,
  TableOperation,
  TableOperationRequest,
  TableView,
} from "./table-operations";

import { IosListSection } from "../../../../../../components/ios/ios-list-section";
import { IosSwitchRow } from "../../../../../../components/ios/ios-switch-row";
import { formatMessage } from "../../../../../../components/tools/tool-messages";
import { ToolSelectRow } from "../../../../../../components/tools/tool-select-row";
import { ToolTextInputRow } from "../../../../../../components/tools/tool-text-input-row";
import { formatBytes } from "../../../../../../lib/format-bytes";
import { getNumberFormat } from "../../../../../../lib/intl-cache";
import { getBaseName } from "../../../../../../lib/tools/file-names";
import { useDebouncedValue } from "../../../../../../lib/tools/use-debounced-value";
import { hasText } from "../../../../../../lib/values";
import { getDelimiterOptions } from "../shared/delimiter-messages";
import { maximumFileBytes, maximumTextCharacters } from "../shared/limits";
import { TableInspectionList } from "../shared/table-inspection-list";
import { getTextSourceLabels } from "../shared/text-source-messages";
import { TextSourcePane } from "../shared/text-source-pane";
import { useParsedTable } from "../shared/use-parsed-table";
import { CsvExport } from "./csv-export";
import { CsvOperations } from "./csv-operations";
import { CsvTable } from "./csv-table";
import {
  applyTableOperation,
  createPatternFilterRequest,
  createStudioTable,
  getVisibleRows,
  runsPattern,
} from "./table-operations";
import { usePatternRowFilter } from "./use-pattern-row-filter";
import { useTableOperationWorker } from "./use-table-operation-worker";

interface CsvStudioProps {
  readonly locale: string;
  readonly messages: ToolMessages<CsvStudioMessageKey>;
}

interface TableEdits {
  readonly hasHeader: boolean;
  readonly history: readonly StudioTable[];
  readonly source: ParsedTable;
  readonly status: string | undefined;
}

interface PendingOperation {
  readonly basis: ParsedTable | StudioTable;
  readonly hasHeader: boolean;
  readonly request: TableOperationRequest;
}

const noMatchingRows: ColumnFilter = { mode: "matchingRows", rowIds: new Set() };

const sample = `order_id,customer,city,amount,ordered_on,status
1001,  Ada Lovelace ,London,129.90,2024-03-02,shipped
1002,Alan Turing,Manchester,45.00,2024-03-03,PENDING
1003,Grace Hopper,New York,,2024-03-03,shipped
1002,Alan Turing,Manchester,45.00,2024-03-03,PENDING
1004,Katherine Johnson,Hampton,310.25,2024-03-05,delivered
1005,Edsger Dijkstra,Amsterdam,18.50,2024-03-06,shipped
,,,,,
1006,Barbara Liskov,Boston,72.10,2024-03-07,delivered`;

const maximumUndoSteps = 30;

export function CsvStudio({ locale, messages }: CsvStudioProps): React.JSX.Element {
  const [text, setText] = useState("");
  const [fileName, setFileName] = useState("table");
  const [delimiter, setDelimiter] = useState<DelimiterChoice>("auto");
  const [hasHeader, setHasHeader] = useState(true);
  const [edits, setEdits] = useState<TableEdits | null>(null);
  const [search, setSearch] = useState("");
  const [filterColumn, setFilterColumn] = useState("all");
  const [filterMode, setFilterMode] = useState<FilterMode>("contains");
  const [filterValue, setFilterValue] = useState("");
  const [sort, setSort] = useState<TableView["sort"]>();
  const [pendingOperation, setPendingOperation] = useState<PendingOperation | null>(null);
  const debouncedText = useDebouncedValue(text, 300);
  const debouncedSearch = useDebouncedValue(search, 200);
  const debouncedFilterValue = useDebouncedValue(filterValue, 200);
  const isTooLarge = debouncedText.length > maximumTextCharacters;
  const { failed, isPending, response } = useParsedTable(
    debouncedText.trim() && !isTooLarge ? { delimiter, hasHeader, text: debouncedText } : null,
  );
  const numberFormat = getNumberFormat(locale, {});

  function nameColumn(position: number) {
    return formatMessage(messages["Column {number}"], { number: position });
  }

  const baseTable = response ? createStudioTable(response.rows, hasHeader, nameColumn) : undefined;
  const currentEdits =
    edits && response && edits.source === response && edits.hasHeader === hasHeader ? edits : null;
  const table = currentEdits?.history.at(-1) ?? baseTable;
  const editBasis = currentEdits?.history.at(-1) ?? response;
  const isPendingOperationCurrent =
    pendingOperation !== null &&
    pendingOperation.basis === editBasis &&
    pendingOperation.hasHeader === hasHeader;
  const operationWork = useTableOperationWorker(
    isPendingOperationCurrent ? pendingOperation.request : null,
  );
  const filterTarget: ColumnTarget =
    filterColumn !== "all" &&
    (table?.columns.some(function matches(column) {
      return column.id === Number(filterColumn);
    }) ??
      false)
      ? Number(filterColumn)
      : "all";
  const isPatternFilter = filterMode === "regex" && debouncedFilterValue !== "";
  const patternFilterRequest =
    table && isPatternFilter
      ? createPatternFilterRequest(table, filterTarget, debouncedFilterValue)
      : undefined;
  const patternFilter = usePatternRowFilter(patternFilterRequest ?? null);
  const patternFilterRowIds = patternFilter.response ? new Set(patternFilter.response) : undefined;
  const columnFilter: ColumnFilter | undefined =
    filterMode === "regex"
      ? isPatternFilter
        ? !patternFilterRequest || patternFilter.failed
          ? noMatchingRows
          : patternFilterRowIds && { mode: "matchingRows", rowIds: patternFilterRowIds }
        : undefined
      : { columnId: filterTarget, mode: filterMode, value: debouncedFilterValue };
  const visibleRows = table
    ? getVisibleRows(table, { search: debouncedSearch, columnFilter, sort })
    : [];
  const filterProblem =
    table && isPatternFilter && !patternFilterRequest
      ? messages["This regular expression is not valid."]
      : patternFilter.failed
        ? messages["The search took too long and was stopped. Try a simpler pattern."]
        : undefined;

  function recordOperation(
    result: OperationResult | undefined,
    failureMessage = messages["Something went wrong. Try again."],
  ) {
    if (!response) return;
    const changedCount = result?.changedCount ?? 0;
    const status = result
      ? changedCount === 0
        ? messages["Nothing changed."]
        : changedCount === 1
          ? messages["1 change applied."]
          : formatMessage(messages["{count} changes applied."], {
              count: numberFormat.format(changedCount),
            })
      : failureMessage;
    const history = currentEdits?.history ?? [];
    setEdits({
      source: response,
      hasHeader,
      history:
        result && changedCount > 0 ? [...history, result.table].slice(-maximumUndoSteps) : history,
      status,
    });
  }

  if (pendingOperation && !operationWork.isPending) {
    setPendingOperation(null);
    if (isPendingOperationCurrent) {
      recordOperation(
        operationWork.failed ? undefined : operationWork.response,
        messages["The search took too long and was stopped. Try a simpler pattern."],
      );
    }
  }

  function applyOperation(operation: TableOperation) {
    if (!table || !editBasis) return;
    if (runsPattern(operation)) {
      setPendingOperation({ basis: editBasis, hasHeader, request: { operation, table } });
      return;
    }
    recordOperation(applyTableOperation(table, operation));
  }

  function undo() {
    if (!currentEdits) return;
    setEdits({ ...currentEdits, history: currentEdits.history.slice(0, -1), status: undefined });
  }

  const inputError = isTooLarge
    ? formatMessage(messages["The input is too large. The limit is {size}."], {
        size: formatBytes(maximumTextCharacters),
      })
    : failed
      ? messages["Something went wrong. Try again."]
      : undefined;
  const summary = table
    ? formatMessage(messages["{rows} rows × {columns} columns"], {
        rows: numberFormat.format(table.rows.length),
        columns: numberFormat.format(table.columns.length),
      })
    : messages["Everything runs on this device. Nothing is uploaded."];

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
        footer={summary}
        error={inputError}
        onFileName={function rememberFileName(name) {
          setFileName(getBaseName(name));
        }}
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
      </IosListSection>
      {table && response ? (
        <>
          <div className="grid items-start gap-6 lg:grid-cols-2 lg:gap-5">
            <IosListSection
              className="px-0"
              header={messages.Filter}
              footer={
                hasText(filterProblem) ? (
                  <span className="text-ios-red">{filterProblem}</span>
                ) : undefined
              }
            >
              <ToolTextInputRow
                label={messages.Search}
                type="search"
                placeholder={messages["Search all cells"]}
                value={search}
                onChange={setSearch}
              />
              <ToolSelectRow
                label={messages.Column}
                value={filterTarget === "all" ? "all" : String(filterTarget)}
                options={[
                  { value: "all", label: messages["All columns"] },
                  ...table.columns.map(function createOption(column) {
                    return { value: String(column.id), label: column.name };
                  }),
                ]}
                onChange={setFilterColumn}
              />
              <ToolSelectRow
                label={messages.Match}
                value={filterMode}
                options={[
                  { value: "contains", label: messages.Contains },
                  { value: "equals", label: messages.Equals },
                  { value: "regex", label: messages["Regular expression"] },
                ]}
                onChange={setFilterMode}
              />
              <ToolTextInputRow
                label={messages.Value}
                value={filterValue}
                monospace
                onChange={setFilterValue}
              />
            </IosListSection>
            <CsvOperations
              columns={table.columns}
              messages={messages}
              canUndo={(currentEdits?.history.length ?? 0) > 0 && !isPendingOperationCurrent}
              isApplying={isPendingOperationCurrent}
              status={currentEdits?.status}
              onApply={applyOperation}
              onUndo={undo}
            />
          </div>
          <section
            aria-busy={isPending || patternFilter.isPending}
            className="flex flex-col transition-opacity duration-200 aria-busy:opacity-60 motion-reduce:transition-none"
          >
            <Text
              as="h2"
              aria-live="polite"
              className="px-5 pb-1.5 text-ios-subheadline font-semibold text-ios-secondary-label"
            >
              {messages.Table} ·{" "}
              {formatMessage(messages["Showing {visible} of {total} rows"], {
                visible: numberFormat.format(visibleRows.length),
                total: numberFormat.format(table.rows.length),
              })}
            </Text>
            <CsvTable
              columns={table.columns}
              rows={visibleRows}
              sort={sort}
              label={messages.Table}
              rowLabel={messages.Row}
              emptyLabel={messages["No rows match."]}
              locale={locale}
              onSortChange={setSort}
            />
          </section>
          <TableInspectionList
            inspection={response.inspection}
            locale={locale}
            messages={messages}
          />
          <CsvExport
            fileName={fileName || "table"}
            locale={locale}
            messages={messages}
            table={table}
          />
        </>
      ) : null}
    </div>
  );
}
