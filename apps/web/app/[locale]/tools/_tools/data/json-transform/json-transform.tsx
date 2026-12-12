"use client";
import type * as React from "react";

import { useState } from "react";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { FlattenPathStyle } from "../shared/flatten-json";
import type { JsonTransformMessageKey } from "./json-transform-messages";
import type {
  JsonIndent,
  JsonOperation,
  JsonTransformError,
  JsonTransformRequest,
  JsonTransformResult,
} from "./transform-json";

import { IosListSection } from "../../../../../../components/ios/ios-list-section";
import { IosSwitchRow } from "../../../../../../components/ios/ios-switch-row";
import { formatMessage } from "../../../../../../components/tools/tool-messages";
import { ToolSelectRow } from "../../../../../../components/tools/tool-select-row";
import { ToolTextInputRow } from "../../../../../../components/tools/tool-text-input-row";
import { formatBytes } from "../../../../../../lib/format-bytes";
import { getNumberFormat } from "../../../../../../lib/intl-cache";
import { useDebouncedValue } from "../../../../../../lib/tools/use-debounced-value";
import { DataOutputPane } from "../shared/data-output-pane";
import { describeJsonSyntaxError } from "../shared/json-error-messages";
import { maximumTextCharacters } from "../shared/limits";
import { TextInputPane } from "../shared/text-input-pane";
import { useWorkerComputation } from "../shared/use-worker-computation";
import { jsonOperations } from "./transform-json";

interface JsonTransformProps {
  readonly locale: string;
  readonly messages: ToolMessages<JsonTransformMessageKey>;
}

const operationLabelKeys = {
  format: "Format",
  minify: "Minify",
  sort: "Sort Keys",
  flatten: "Flatten",
  unflatten: "Unflatten",
  escape: "Escape",
  unescape: "Unescape",
} as const satisfies Record<JsonOperation, JsonTransformMessageKey>;

const indentLabelKeys = {
  "2": "2 spaces",
  "4": "4 spaces",
  tab: "Tabs",
} as const satisfies Record<JsonIndent, JsonTransformMessageKey>;

function createTransformWorker() {
  return new Worker(new URL("./json-transform-worker.ts", import.meta.url), { type: "module" });
}

async function loadTransform() {
  return (await import("./transform-json")).transformJson;
}

export function JsonTransform({ locale, messages }: JsonTransformProps): React.JSX.Element {
  const [input, setInput] = useState("");
  const [operation, setOperation] = useState<JsonOperation>("format");
  const [indent, setIndent] = useState<JsonIndent>("2");
  const [naturalSort, setNaturalSort] = useState(false);
  const [pathStyle, setPathStyle] = useState<FlattenPathStyle>("dot");
  const [delimiter, setDelimiter] = useState(".");
  const debouncedInput = useDebouncedValue(input, 300);
  const isTooLarge = debouncedInput.length > maximumTextCharacters;
  const request: JsonTransformRequest | null =
    debouncedInput.trim() && !isTooLarge
      ? { input: debouncedInput, operation, indent, naturalSort, pathStyle, delimiter }
      : null;
  const { failed, isPending, response } = useWorkerComputation<
    JsonTransformRequest,
    JsonTransformResult
  >({
    createWorker: createTransformWorker,
    loadFallback: loadTransform,
    request,
  });
  const result = request ? response : undefined;

  function describeError(error: JsonTransformError) {
    switch (error.kind) {
      case "syntax":
        return describeJsonSyntaxError(error.error, messages);
      case "conflict":
        return formatMessage(messages["Key “{key}” conflicts with another key."], {
          key: error.key,
        });
      case "not-flat":
        return messages["Unflatten needs a flat JSON object."];
      case "not-string":
        return messages["This is not a valid JSON string."];
      default:
        throw new RangeError("Unexpected kind");
    }
  }

  const error = isTooLarge
    ? formatMessage(messages["The input is too large. The limit is {size}."], {
        size: formatBytes(maximumTextCharacters),
      })
    : failed
      ? messages["Something went wrong. Try again."]
      : result?.status === "invalid"
        ? describeError(result.error)
        : undefined;
  const output = result?.status === "valid" ? result.output : "";
  const savedBytes = result?.status === "valid" ? result.inputBytes - result.outputBytes : 0;
  const outputNote =
    operation === "minify" && result?.status === "valid" && result.inputBytes > 0
      ? formatMessage(messages["{saved} saved ({percent}% smaller)"], {
          saved: formatBytes(Math.max(0, savedBytes)),
          percent: getNumberFormat(locale, { maximumFractionDigits: 1 }).format(
            Math.max(0, (savedBytes / result.inputBytes) * 100),
          ),
        })
      : undefined;
  const usesIndent =
    operation === "format" ||
    operation === "sort" ||
    operation === "flatten" ||
    operation === "unflatten";
  const usesPaths = operation === "flatten" || operation === "unflatten";

  return (
    <>
      <TextInputPane
        heading={messages.Input}
        value={input}
        placeholder={messages["Paste JSON, or text to escape"]}
        error={error}
        footer={messages["Everything runs on this device. Nothing is uploaded."]}
        onChange={setInput}
      />
      <IosListSection className="px-0" header={messages.Options}>
        <ToolSelectRow
          label={messages.Operation}
          value={operation}
          options={jsonOperations.map(function createOption(value) {
            return { value, label: messages[operationLabelKeys[value]] };
          })}
          onChange={setOperation}
        />
        {usesIndent ? (
          <ToolSelectRow
            label={messages.Indentation}
            value={indent}
            options={(["2", "4", "tab"] as const).map(function createOption(value) {
              return { value, label: messages[indentLabelKeys[value]] };
            })}
            onChange={setIndent}
          />
        ) : null}
        {operation === "sort" ? (
          <IosSwitchRow
            label={messages["Natural sort order"]}
            checked={naturalSort}
            onCheckedChange={setNaturalSort}
          />
        ) : null}
        {usesPaths ? (
          <>
            <ToolSelectRow
              label={messages["Path style"]}
              value={pathStyle}
              options={[
                { value: "dot", label: messages.Dots },
                { value: "bracket", label: messages["Brackets for indexes"] },
              ]}
              onChange={setPathStyle}
            />
            <ToolTextInputRow
              label={messages.Delimiter}
              value={delimiter}
              monospace
              onChange={setDelimiter}
            />
          </>
        ) : null}
      </IosListSection>
      <DataOutputPane
        heading={messages.Output}
        value={output}
        isPending={isPending}
        locale={locale}
        fileName={operation === "escape" || operation === "unescape" ? "output.txt" : "output.json"}
        mimeType={
          operation === "escape" || operation === "unescape" ? "text/plain" : "application/json"
        }
        footer={outputNote}
        labels={{
          copy: messages.Copy,
          copied: messages.Copied,
          download: messages.Download,
          truncated:
            messages["Showing the first {count} characters. Copy or download the full output."],
        }}
      />
    </>
  );
}
