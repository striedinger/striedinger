"use client";
import type * as React from "react";

import { useState } from "react";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { DelimiterChoice, QuoteStyle } from "../shared/delimited-text";
import type { SqlDialect } from "../shared/write-sql";
import type {
  ConvertError,
  ConvertRequest,
  ConvertResponse,
  DetectedFormat,
  InputFormat,
  OutputFormat,
} from "./convert-formats";
import type { DataConverterMessageKey } from "./data-converter-messages";

import { IosListSection } from "../../../../../../components/ios/ios-list-section";
import { IosSwitchRow } from "../../../../../../components/ios/ios-switch-row";
import { formatMessage } from "../../../../../../components/tools/tool-messages";
import { ToolNumberRow } from "../../../../../../components/tools/tool-number-row";
import { ToolSelectRow } from "../../../../../../components/tools/tool-select-row";
import { ToolTextInputRow } from "../../../../../../components/tools/tool-text-input-row";
import { formatBytes } from "../../../../../../lib/format-bytes";
import { getNumberFormat } from "../../../../../../lib/intl-cache";
import { getBaseName } from "../../../../../../lib/tools/file-names";
import { useDebouncedValue } from "../../../../../../lib/tools/use-debounced-value";
import { DataOutputPane } from "../shared/data-output-pane";
import { getDelimiterOptions } from "../shared/delimiter-messages";
import { describeJsonSyntaxError } from "../shared/json-error-messages";
import { maximumFileBytes, maximumTextCharacters } from "../shared/limits";
import { getOutputLabels, getTextSourceLabels } from "../shared/text-source-messages";
import { TextSourcePane } from "../shared/text-source-pane";
import { useWorkerComputation } from "../shared/use-worker-computation";
import { sqlDialects } from "../shared/write-sql";
import { inputFormats, outputExtensions, outputFormats } from "./convert-formats";

interface DataConverterProps {
  readonly locale: string;
  readonly messages: ToolMessages<DataConverterMessageKey>;
}

const sample = `id,name,email,signed_up,plan,active
1,Ada Lovelace,ada@example.com,2024-01-15,pro,true
2,Alan Turing,alan@example.com,2024-02-03,free,false
3,"Hopper, Grace",grace@example.com,2024-03-21,team,true`;

const formatNames: Readonly<Record<DetectedFormat, string>> = {
  csv: "CSV",
  tsv: "TSV",
  json: "JSON",
  ndjson: "NDJSON",
  yaml: "YAML",
  xml: "XML",
};

const outputMimeTypes: Readonly<Record<OutputFormat, string>> = {
  csv: "text/csv",
  tsv: "text/tab-separated-values",
  delimited: "text/plain",
  json: "application/json",
  ndjson: "application/x-ndjson",
  yaml: "application/yaml",
  xml: "application/xml",
  markdown: "text/markdown",
  html: "text/html",
  sql: "application/sql",
};

const sqlDialectLabels: Readonly<Record<SqlDialect, string>> = {
  postgresql: "PostgreSQL",
  mysql: "MySQL",
  sqlite: "SQLite",
  sqlserver: "SQL Server",
};

const tabularOutputs = new Set<OutputFormat>([
  "csv",
  "tsv",
  "delimited",
  "markdown",
  "html",
  "sql",
]);
const delimitedOutputs = new Set<OutputFormat>(["csv", "tsv", "delimited"]);

function createConverterWorker() {
  return new Worker(new URL("./data-converter-worker.ts", import.meta.url), { type: "module" });
}

async function loadConvertData() {
  return (await import("./convert-data")).convertData;
}

export function DataConverter({ locale, messages }: DataConverterProps): React.JSX.Element {
  const [input, setInput] = useState("");
  const [fileName, setFileName] = useState("data");
  const [inputFormat, setInputFormat] = useState<InputFormat>("auto");
  const [inputDelimiter, setInputDelimiter] = useState<DelimiterChoice>("auto");
  const [hasHeader, setHasHeader] = useState(true);
  const [inferTypes, setInferTypes] = useState(true);
  const [outputFormat, setOutputFormat] = useState<OutputFormat>("json");
  const [outputDelimiter, setOutputDelimiter] = useState(";");
  const [quoteStyle, setQuoteStyle] = useState<QuoteStyle>("minimal");
  const [lineEnding, setLineEnding] = useState<"\n" | "\r\n">("\n");
  const [writeHeader, setWriteHeader] = useState(true);
  const [jsonShape, setJsonShape] = useState<"arrays" | "objects">("objects");
  const [prettyJson, setPrettyJson] = useState(true);
  const [flattenNested, setFlattenNested] = useState(true);
  const [sqlDialect, setSqlDialect] = useState<SqlDialect>("postgresql");
  const [tableName, setTableName] = useState("data");
  const [includeCreateTable, setIncludeCreateTable] = useState(true);
  const [batchSize, setBatchSize] = useState(100);
  const debouncedInput = useDebouncedValue(input, 300);
  const isTooLarge = debouncedInput.length > maximumTextCharacters;
  const request: ConvertRequest | null =
    debouncedInput.trim() && !isTooLarge
      ? {
          input: debouncedInput,
          inputFormat,
          inputDelimiter,
          hasHeader,
          inferTypes,
          outputFormat,
          outputDelimiter,
          quoteStyle,
          lineEnding,
          writeHeader,
          jsonShape,
          prettyJson,
          flattenNested,
          sqlDialect,
          tableName,
          includeCreateTable,
          batchSize: Number.isFinite(batchSize) ? batchSize : 100,
        }
      : null;
  const { failed, isPending, response } = useWorkerComputation<ConvertRequest, ConvertResponse>({
    createWorker: createConverterWorker,
    loadFallback: loadConvertData,
    request,
  });
  const result = request ? response : undefined;
  const numberFormat = getNumberFormat(locale, {});
  const detectedFormat =
    result && result.status !== "empty"
      ? result.detectedFormat
      : inputFormat === "auto"
        ? undefined
        : inputFormat;
  const readsDelimited =
    detectedFormat === "csv" || detectedFormat === "tsv" || inputFormat === "csv";
  const readsTree = detectedFormat !== undefined && !readsDelimited;

  function describeError(error: ConvertError) {
    switch (error.kind) {
      case "json":
        return describeJsonSyntaxError(error.error, messages);
      case "ndjson":
        return formatMessage(messages["Line {line} is not valid JSON."], { line: error.line });
      case "yaml":
        return formatMessage(messages["Line {line}, column {column}: invalid YAML."], {
          line: error.line,
          column: error.column,
        });
      case "xml":
        return formatMessage(messages["Line {line}: invalid XML."], { line: error.line });
      default:
        throw new RangeError("Unexpected kind");
    }
  }

  const inputError = isTooLarge
    ? formatMessage(messages["The input is too large. The limit is {size}."], {
        size: formatBytes(maximumTextCharacters),
      })
    : failed
      ? messages["Something went wrong. Try again."]
      : result?.status === "invalid"
        ? describeError(result.error)
        : undefined;
  const inputNote =
    result?.status === "valid"
      ? [
          inputFormat === "auto"
            ? formatMessage(messages["Detected {format}"], {
                format: formatNames[result.detectedFormat],
              })
            : undefined,
          formatMessage(messages["{rows} rows × {columns} columns"], {
            rows: numberFormat.format(result.rowCount),
            columns: numberFormat.format(result.columnCount),
          }),
        ]
          .filter(Boolean)
          .join(" · ")
      : messages["Everything runs on this device. Nothing is uploaded."];

  const outputFormatLabels: Readonly<Record<OutputFormat, string>> = {
    csv: "CSV",
    tsv: "TSV",
    delimited: messages["Custom delimiter"],
    json: "JSON",
    ndjson: "NDJSON",
    yaml: "YAML",
    xml: "XML",
    markdown: messages["Markdown table"],
    html: messages["HTML table"],
    sql: "SQL",
  };

  return (
    <div className="flex flex-col gap-6">
      <div className="grid gap-6 lg:grid-cols-2 lg:gap-5">
        <TextSourcePane
          heading={messages.Input}
          value={input}
          accept=".csv,.tsv,.txt,.json,.ndjson,.jsonl,.yaml,.yml,.xml,text/*,application/json"
          maximumBytes={Math.min(maximumFileBytes, maximumTextCharacters)}
          sample={sample}
          size="lg"
          labels={getTextSourceLabels(
            messages,
            messages["Paste CSV, TSV, JSON, NDJSON, YAML, or XML"],
          )}
          footer={inputNote}
          error={inputError}
          onFileName={function rememberFileName(name) {
            setFileName(getBaseName(name));
          }}
          onChange={setInput}
        />
        <DataOutputPane
          heading={messages.Output}
          value={result?.status === "valid" ? result.output : ""}
          isPending={isPending}
          locale={locale}
          fileName={`${fileName || "data"}.${outputExtensions[outputFormat]}`}
          mimeType={outputMimeTypes[outputFormat]}
          labels={getOutputLabels(messages)}
        />
      </div>
      <div className="grid items-start gap-6 lg:grid-cols-2 lg:gap-5">
        <IosListSection className="px-0" header={messages.Input}>
          <ToolSelectRow
            label={messages.Format}
            value={inputFormat}
            options={inputFormats.map(function createOption(value) {
              return { value, label: value === "auto" ? messages.Auto : formatNames[value] };
            })}
            onChange={setInputFormat}
          />
          {readsDelimited && detectedFormat !== "tsv" ? (
            <ToolSelectRow
              label={messages.Delimiter}
              value={inputDelimiter}
              options={getDelimiterOptions(messages, true)}
              onChange={setInputDelimiter}
            />
          ) : null}
          {readsDelimited ? (
            <IosSwitchRow
              label={messages["First row is a header"]}
              checked={hasHeader}
              onCheckedChange={setHasHeader}
            />
          ) : null}
          {readsDelimited || detectedFormat === "xml" ? (
            <IosSwitchRow
              label={messages["Detect numbers, booleans, and null"]}
              checked={inferTypes}
              onCheckedChange={setInferTypes}
            />
          ) : null}
        </IosListSection>
        <IosListSection className="px-0" header={messages.Output}>
          <ToolSelectRow
            label={messages.Format}
            value={outputFormat}
            options={outputFormats.map(function createOption(value) {
              return { value, label: outputFormatLabels[value] };
            })}
            onChange={setOutputFormat}
          />
          {outputFormat === "delimited" ? (
            <ToolTextInputRow
              label={messages.Delimiter}
              value={outputDelimiter}
              monospace
              onChange={setOutputDelimiter}
            />
          ) : null}
          {delimitedOutputs.has(outputFormat) ? (
            <>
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
            </>
          ) : null}
          {delimitedOutputs.has(outputFormat) ||
          (outputFormat === "json" && jsonShape === "arrays") ? (
            <IosSwitchRow
              label={messages["Write a header row"]}
              checked={writeHeader}
              onCheckedChange={setWriteHeader}
            />
          ) : null}
          {outputFormat === "json" && !readsTree ? (
            <ToolSelectRow
              label={messages["Rows as"]}
              value={jsonShape}
              options={[
                { value: "objects", label: messages.Objects },
                { value: "arrays", label: messages.Arrays },
              ]}
              onChange={setJsonShape}
            />
          ) : null}
          {outputFormat === "json" ? (
            <IosSwitchRow
              label={messages["Pretty print"]}
              checked={prettyJson}
              onCheckedChange={setPrettyJson}
            />
          ) : null}
          {tabularOutputs.has(outputFormat) && readsTree ? (
            <IosSwitchRow
              label={messages["Flatten nested objects"]}
              checked={flattenNested}
              onCheckedChange={setFlattenNested}
            />
          ) : null}
          {outputFormat === "sql" ? (
            <>
              <ToolSelectRow
                label={messages["SQL dialect"]}
                value={sqlDialect}
                options={sqlDialects.map(function createOption(value) {
                  return { value, label: sqlDialectLabels[value] };
                })}
                onChange={setSqlDialect}
              />
              <ToolTextInputRow
                label={messages["Table name"]}
                value={tableName}
                monospace
                onChange={setTableName}
              />
              <IosSwitchRow
                label={messages["Include CREATE TABLE"]}
                checked={includeCreateTable}
                onCheckedChange={setIncludeCreateTable}
              />
              <ToolNumberRow
                label={messages["Rows per INSERT"]}
                value={batchSize}
                min={1}
                max={1000}
                step={1}
                onChange={setBatchSize}
              />
            </>
          ) : null}
        </IosListSection>
      </div>
    </div>
  );
}
