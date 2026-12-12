"use client";
import type * as React from "react";

import { Text } from "@workspace/ui/components/text";
import { useState } from "react";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { JsonPathMessageKey } from "./json-path-messages";
import type { JsonPathRequest, JsonPathResponse } from "./query-json";

import { IosListSection } from "../../../../../../components/ios/ios-list-section";
import { ToolCopyButton } from "../../../../../../components/tools/tool-copy-button";
import { ToolCopyValueRow } from "../../../../../../components/tools/tool-copy-value-row";
import { formatMessage } from "../../../../../../components/tools/tool-messages";
import { ToolSelectRow } from "../../../../../../components/tools/tool-select-row";
import { ToolTextInputRow } from "../../../../../../components/tools/tool-text-input-row";
import { formatBytes } from "../../../../../../lib/format-bytes";
import { getNumberFormat } from "../../../../../../lib/intl-cache";
import { useDebouncedValue } from "../../../../../../lib/tools/use-debounced-value";
import { describeJsonSyntaxError } from "../shared/json-error-messages";
import { maximumTextCharacters, patternTimeoutMilliseconds } from "../shared/limits";
import { SampleButton } from "../shared/sample-button";
import { TextInputPane } from "../shared/text-input-pane";
import { useWorkerComputation } from "../shared/use-worker-computation";
import { jsonPathExamples, jsonPathSample } from "./json-path-examples";
import { JsonPathSyntax } from "./json-path-syntax";

interface JsonPathTesterProps {
  readonly locale: string;
  readonly messages: ToolMessages<JsonPathMessageKey>;
}

function createJsonPathWorker() {
  return new Worker(new URL("./json-path-worker.ts", import.meta.url), { type: "module" });
}

async function loadQueryJson() {
  return (await import("./query-json")).queryJson;
}

export function JsonPathTester({ locale, messages }: JsonPathTesterProps): React.JSX.Element {
  const [input, setInput] = useState("");
  const [query, setQuery] = useState("$..book[?(@.price < 10)].title");
  const debouncedInput = useDebouncedValue(input, 300);
  const debouncedQuery = useDebouncedValue(query, 200);
  const isTooLarge = debouncedInput.length > maximumTextCharacters;
  const request: JsonPathRequest | null =
    debouncedInput.trim() && debouncedQuery.trim() && !isTooLarge
      ? { input: debouncedInput, query: debouncedQuery }
      : null;
  const { failed, isPending, response } = useWorkerComputation<JsonPathRequest, JsonPathResponse>({
    createWorker: createJsonPathWorker,
    loadFallback: loadQueryJson,
    request,
    timeoutMilliseconds: patternTimeoutMilliseconds,
  });
  const result = request ? response : undefined;
  const numberFormat = getNumberFormat(locale, {});

  const inputError = isTooLarge
    ? formatMessage(messages["The input is too large. The limit is {size}."], {
        size: formatBytes(maximumTextCharacters),
      })
    : failed
      ? messages["Something went wrong. Try again."]
      : result?.status === "invalid-json"
        ? describeJsonSyntaxError(result.error, messages)
        : undefined;

  function describeCount(count: number) {
    if (count === 0) return messages["No matches"];
    if (count === 1) return messages["1 match"];
    return formatMessage(messages["{count} matches"], { count: numberFormat.format(count) });
  }

  const notes =
    result?.status === "valid"
      ? [
          result.truncated
            ? formatMessage(messages["The query stops at {count} matches."], {
                count: numberFormat.format(result.total),
              })
            : undefined,
          result.rows.length < result.total
            ? formatMessage(messages["Showing the first {count} matches."], {
                count: numberFormat.format(result.rows.length),
              })
            : undefined,
        ].filter(Boolean)
      : [];

  return (
    <>
      <TextInputPane
        heading={messages.Input}
        value={input}
        placeholder={messages["Paste JSON to query"]}
        error={inputError}
        footer={messages["Everything runs on this device. Nothing is uploaded."]}
        action={
          <SampleButton
            label={messages.Sample}
            onClick={function loadSample() {
              setInput(jsonPathSample);
            }}
          />
        }
        onChange={setInput}
      />
      <IosListSection
        className="px-0"
        header={messages.Query}
        footer={
          result?.status === "invalid-query" ? (
            <span className="text-ios-red">
              {formatMessage(messages["Invalid expression at character {position}."], {
                position: result.position,
              })}
            </span>
          ) : undefined
        }
      >
        <ToolTextInputRow label={messages.Expression} value={query} monospace onChange={setQuery} />
        <ToolSelectRow
          label={messages.Examples}
          value=""
          options={[
            { value: "", label: messages["Choose an example"] },
            ...jsonPathExamples.map(function createOption(example) {
              return { value: example, label: example };
            }),
          ]}
          onChange={function chooseExample(example) {
            if (!example) return;
            setQuery(example);
            if (!input.trim()) setInput(jsonPathSample);
          }}
        />
      </IosListSection>
      {result?.status === "valid" ? (
        <section
          aria-live="polite"
          aria-busy={isPending}
          className="flex flex-col transition-opacity duration-200 aria-busy:opacity-60 motion-reduce:transition-none"
        >
          <div className="flex min-h-9 items-end justify-between gap-3 px-5 pb-1.5">
            <Text as="h2" className="text-ios-subheadline font-semibold text-ios-secondary-label">
              {messages.Results} · {describeCount(result.total)}
            </Text>
            <ToolCopyButton
              label={messages.Copy}
              copiedLabel={messages.Copied}
              value={result.total ? result.json : ""}
            />
          </div>
          {result.rows.length > 0 ? (
            <ul className="m-0 flex list-none flex-col overflow-hidden rounded-ios-xl bg-ios-grouped-cell p-0">
              {result.rows.map(function renderRow(row) {
                return (
                  <ToolCopyValueRow
                    key={row.id}
                    label={row.path}
                    value={row.preview}
                    monospace
                    copyLabel={messages.Copy}
                    copiedLabel={messages.Copied}
                  />
                );
              })}
            </ul>
          ) : null}
          {notes.map(function renderNote(note) {
            return (
              <Text key={note} className="px-5 pt-2 text-ios-footnote text-ios-secondary-label">
                {note}
              </Text>
            );
          })}
        </section>
      ) : null}
      <JsonPathSyntax messages={messages} />
    </>
  );
}
