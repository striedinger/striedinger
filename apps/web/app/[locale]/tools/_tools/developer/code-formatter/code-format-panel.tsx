"use client";
import type * as React from "react";

import { Text } from "@workspace/ui/components/text";
import { useEffect, useState } from "react";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { CodeFormatterMessageKey } from "./code-formatter-messages";
import type * as FormatCodeModule from "./format-code";
import type {
  CodeLanguage,
  FormatAction,
  FormatCodeRequest,
  FormatCodeResult,
  IndentStyle,
  KeywordCase,
  SqlDialect,
} from "./format-code";

import { iosChipButtonClassName } from "../../../../../../components/ios/ios-button-styles";
import { IosListSection } from "../../../../../../components/ios/ios-list-section";
import { IosSegmentedControl } from "../../../../../../components/ios/ios-segmented-control";
import { IosValueRow } from "../../../../../../components/ios/ios-value-row";
import { ToolCopyButton } from "../../../../../../components/tools/tool-copy-button";
import { formatMessage } from "../../../../../../components/tools/tool-messages";
import { ToolSelectRow } from "../../../../../../components/tools/tool-select-row";
import { ToolTextPane } from "../../../../../../components/tools/tool-text-pane";
import { consumeResult } from "../../../../../../lib/consume-result";
import { downloadBlob } from "../../../../../../lib/download-blob";
import { formatBytes } from "../../../../../../lib/format-bytes";
import { useDebouncedRequest } from "../../../../../../lib/tools/use-debounced-value";
import { CodeHighlightedOutput } from "./code-highlighted-output";
import { codeSamples } from "./code-samples";
import { describeFormatError } from "./describe-format-error";
import { codeLanguages, sqlDialects } from "./format-code";

interface CodeFormatPanelProps {
  readonly messages: ToolMessages<CodeFormatterMessageKey>;
}

const languageLabels: Readonly<Record<CodeLanguage, string>> = {
  css: "CSS",
  html: "HTML",
  javascript: "JavaScript",
  json: "JSON",
  sql: "SQL",
  xml: "XML",
  yaml: "YAML",
};

const languageFiles: Readonly<
  Record<CodeLanguage, { readonly extension: string; readonly type: string }>
> = {
  css: { extension: "css", type: "text/css" },
  html: { extension: "html", type: "text/html" },
  javascript: { extension: "js", type: "text/javascript" },
  json: { extension: "json", type: "application/json" },
  sql: { extension: "sql", type: "application/sql" },
  xml: { extension: "xml", type: "application/xml" },
  yaml: { extension: "yaml", type: "application/yaml" },
};

const dialectLabels: Readonly<Record<Exclude<SqlDialect, "sql">, string>> = {
  bigquery: "BigQuery",
  clickhouse: "ClickHouse",
  db2: "Db2",
  duckdb: "DuckDB",
  mariadb: "MariaDB",
  mysql: "MySQL",
  plsql: "Oracle PL/SQL",
  postgresql: "PostgreSQL",
  redshift: "Amazon Redshift",
  snowflake: "Snowflake",
  spark: "Spark SQL",
  sqlite: "SQLite",
  transactsql: "SQL Server (T-SQL)",
  trino: "Trino",
};

const maximumInputLength = 2_000_000;
const textEncoder = new TextEncoder();

export function CodeFormatPanel({ messages }: CodeFormatPanelProps): React.JSX.Element {
  const [language, setLanguage] = useState<CodeLanguage>("json");
  const [action, setAction] = useState<FormatAction>("beautify");
  const [indent, setIndent] = useState<IndentStyle>("2");
  const [sqlDialect, setSqlDialect] = useState<SqlDialect>("sql");
  const [keywordCase, setKeywordCase] = useState<KeywordCase>("upper");
  const [text, setText] = useState("");
  const [formatted, setFormatted] = useState<{
    readonly key: FormatCodeRequest;
    readonly result: FormatCodeResult;
  } | null>(null);

  const requestKey = useDebouncedRequest(
    text.trim()
      ? ({
          action,
          indent,
          keywordCase,
          language,
          sqlDialect,
          text,
        } satisfies FormatCodeRequest)
      : null,
    250,
  );
  const result = formatted?.key === requestKey ? formatted.result : null;

  useEffect(
    function formatInput(): (() => void) | undefined {
      if (requestKey === null) return undefined;
      let isCurrent = true;
      const key = requestKey;
      consumeResult(
        import("./format-code").then(function runFormatter<
          InputProps extends typeof FormatCodeModule,
        >({ formatCode }: Readonly<InputProps>) {
          return formatCode(key);
        }),
        function showResult(nextResult) {
          if (isCurrent) setFormatted({ key, result: nextResult });
        },
      ).catch(function showFailure() {
        if (isCurrent) {
          setFormatted({
            key,
            result: { status: "error", column: null, detail: "", line: null, xmlError: null },
          });
        }
      });
      return function ignoreStaleResult() {
        isCurrent = false;
      };
    },
    [requestKey],
  );

  const output = result?.status === "ok" ? result.output : "";
  const inputBytes = textEncoder.encode(text).length;
  const outputBytes = textEncoder.encode(output).length;
  const change = inputBytes > 0 ? (outputBytes - inputBytes) / inputBytes : 0;
  const percent = new Intl.NumberFormat(undefined, {
    maximumFractionDigits: 1,
    style: "percent",
  }).format(Math.abs(change));

  function renderStatus() {
    if (requestKey === null) return null;
    if (!result) return <Text as="span">{messages["Formatting…"]}</Text>;
    if (result.status === "error") {
      return (
        <Text as="span" role="alert" className="text-ios-red">
          {describeFormatError(result, messages)}
        </Text>
      );
    }
    return null;
  }

  return (
    <>
      <IosListSection className="px-0" header={messages.Options}>
        <ToolSelectRow
          label={messages["Code language"]}
          value={language}
          options={codeLanguages.map(function toOption(value) {
            return { label: languageLabels[value], value };
          })}
          onChange={setLanguage}
        />
        <li className="px-4 py-3">
          <IosSegmentedControl
            label={messages.Mode}
            value={action}
            options={[
              { label: messages.Beautify, value: "beautify" },
              { label: messages.Minify, value: "minify" },
            ]}
            onChange={setAction}
          />
        </li>
        {action === "beautify" ? (
          <ToolSelectRow
            label={messages.Indentation}
            value={indent}
            options={[
              { label: messages["2 spaces"], value: "2" },
              { label: messages["4 spaces"], value: "4" },
              { label: messages.Tab, value: "tab" },
            ]}
            onChange={setIndent}
          />
        ) : null}
        {language === "sql" && action === "beautify" ? (
          <>
            <ToolSelectRow
              label={messages["SQL dialect"]}
              value={sqlDialect}
              options={sqlDialects.map(function toOption(value) {
                return {
                  label: value === "sql" ? messages["Standard SQL"] : dialectLabels[value],
                  value,
                };
              })}
              onChange={setSqlDialect}
            />
            <ToolSelectRow
              label={messages["Keyword case"]}
              value={keywordCase}
              options={[
                { label: messages.Uppercase, value: "upper" },
                { label: messages.Lowercase, value: "lower" },
                { label: messages["Keep as written"], value: "preserve" },
              ]}
              onChange={setKeywordCase}
            />
          </>
        ) : null}
      </IosListSection>
      <ToolTextPane
        heading={messages.Input}
        value={text}
        placeholder={messages["Paste code to format."]}
        maxLength={maximumInputLength}
        monospace
        invalid={result?.status === "error"}
        action={
          <button
            type="button"
            className={iosChipButtonClassName}
            onClick={function loadSample() {
              setText(codeSamples[language]);
            }}
          >
            {messages.Sample}
          </button>
        }
        footer={
          <span aria-live="polite">
            {renderStatus()}
            {language === "javascript" && action === "minify"
              ? messages[
                  "JavaScript minification removes comments and whitespace only; names stay the same."
                ]
              : null}
          </span>
        }
        onChange={setText}
      />
      {output ? (
        <section aria-label={messages.Output} className="flex flex-col gap-2">
          <div className="flex items-center justify-between gap-3 px-5">
            <Text as="h2" className="text-ios-subheadline font-semibold text-ios-secondary-label">
              {messages.Output}
            </Text>
            <div className="flex items-center gap-2">
              <button
                type="button"
                className={iosChipButtonClassName}
                onClick={function downloadOutput() {
                  const file = languageFiles[language];
                  downloadBlob(
                    new Blob([output], { type: file.type }),
                    `${action === "minify" ? "minified" : "formatted"}.${file.extension}`,
                  );
                }}
              >
                {messages.Download}
              </button>
              <ToolCopyButton label={messages.Copy} copiedLabel={messages.Copied} value={output} />
            </div>
          </div>
          <CodeHighlightedOutput code={output} language={language} label={messages.Output} />
          <IosListSection className="px-0">
            <IosValueRow label={messages["Original size"]} value={formatBytes(inputBytes)} />
            <IosValueRow
              label={messages["New size"]}
              value={`${formatBytes(outputBytes)} · ${formatMessage(
                messages[change <= 0 ? "{percent} smaller" : "{percent} larger"],
                { percent },
              )}`}
              status={change <= 0 ? "positive" : undefined}
            />
          </IosListSection>
        </section>
      ) : null}
    </>
  );
}
