"use client";
import type * as React from "react";

import { CheckCircleIcon } from "@workspace/icons/check-circle-icon";
import { Text } from "@workspace/ui/components/text";
import { useState } from "react";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { JsonSchemaMessageKey } from "./json-schema-messages";
import type { JsonSchemaRequest, JsonSchemaResponse } from "./process-json-schema";

import { iosChipButtonClassName } from "../../../../../../components/ios/ios-button-styles";
import { IosListSection } from "../../../../../../components/ios/ios-list-section";
import { IosSegmentedControl } from "../../../../../../components/ios/ios-segmented-control";
import { IosSwitchRow } from "../../../../../../components/ios/ios-switch-row";
import { IosValueRow } from "../../../../../../components/ios/ios-value-row";
import { formatMessage } from "../../../../../../components/tools/tool-messages";
import { ToolTextInputRow } from "../../../../../../components/tools/tool-text-input-row";
import { formatBytes } from "../../../../../../lib/format-bytes";
import { getNumberFormat } from "../../../../../../lib/intl-cache";
import { useDebouncedValue } from "../../../../../../lib/tools/use-debounced-value";
import { DataOutputPane } from "../shared/data-output-pane";
import { describeJsonSyntaxError } from "../shared/json-error-messages";
import { maximumTextCharacters, patternTimeoutMilliseconds } from "../shared/limits";
import { SampleButton } from "../shared/sample-button";
import { TextInputPane } from "../shared/text-input-pane";
import { useWorkerComputation } from "../shared/use-worker-computation";
import { describeSchemaViolation } from "./describe-schema-violation";

interface JsonSchemaToolProps {
  readonly locale: string;
  readonly messages: ToolMessages<JsonSchemaMessageKey>;
}

type SchemaMode = "infer" | "validate";

const sampleDocuments = `[
  { "id": "6f1c2c1e-3c1a-4c55-9a7e-0b2f8e6e0d12", "email": "ada@example.com", "role": "admin", "age": 36, "joined": "2024-05-01T10:00:00Z" },
  { "id": "0b6c5c1e-3c1a-4c55-9a7e-0b2f8e6e0d11", "email": "alan@example.com", "role": "user", "age": 41, "joined": "2024-06-12T08:30:00Z", "website": "https://example.com" },
  { "id": "1a6c5c1e-3c1a-4c55-9a7e-0b2f8e6e0d13", "email": "grace@example.com", "role": "user", "age": 29.5, "joined": "2024-07-03T16:45:00Z" }
]`;

const maximumShownErrors = 200;

function createSchemaWorker() {
  return new Worker(new URL("./json-schema-worker.ts", import.meta.url), { type: "module" });
}

async function loadProcessSchema() {
  return (await import("./process-json-schema")).processJsonSchema;
}

export function JsonSchemaTool({ locale, messages }: JsonSchemaToolProps): React.JSX.Element {
  const [mode, setMode] = useState<SchemaMode>("infer");
  const [samples, setSamples] = useState("");
  const [schema, setSchema] = useState("");
  const [document, setDocument] = useState("");
  const [title, setTitle] = useState("");
  const [detectFormats, setDetectFormats] = useState(true);
  const [detectEnums, setDetectEnums] = useState(false);
  const [includeExamples, setIncludeExamples] = useState(false);
  const [closedObjects, setClosedObjects] = useState(false);
  const debouncedSamples = useDebouncedValue(samples, 300);
  const debouncedSchema = useDebouncedValue(schema, 300);
  const debouncedDocument = useDebouncedValue(document, 300);
  const numberFormat = getNumberFormat(locale, {});
  const isTooLarge = [debouncedSamples, debouncedSchema, debouncedDocument].some(
    function exceedsLimit(text) {
      return text.length > maximumTextCharacters;
    },
  );
  const inferRequest: JsonSchemaRequest | null =
    debouncedSamples.trim() && !isTooLarge
      ? {
          mode: "infer",
          input: debouncedSamples,
          options: { title, detectFormats, detectEnums, includeExamples, closedObjects },
        }
      : null;
  const validateRequest: JsonSchemaRequest | null =
    mode === "validate" && debouncedSchema.trim() && debouncedDocument.trim() && !isTooLarge
      ? { mode: "validate", input: debouncedDocument, schema: debouncedSchema }
      : null;
  const inference = useWorkerComputation<JsonSchemaRequest, JsonSchemaResponse>({
    createWorker: createSchemaWorker,
    loadFallback: loadProcessSchema,
    request: inferRequest,
  });
  const validation = useWorkerComputation<JsonSchemaRequest, JsonSchemaResponse>({
    createWorker: createSchemaWorker,
    loadFallback: loadProcessSchema,
    request: validateRequest,
    timeoutMilliseconds: patternTimeoutMilliseconds,
  });
  const inferResult = inferRequest ? inference.response : undefined;
  const validateResult = validateRequest ? validation.response : undefined;
  const result = mode === "infer" ? inferResult : validateResult;
  const failed = mode === "infer" ? inference.failed : validation.failed;
  const isPending = mode === "infer" ? inference.isPending : validation.isPending;
  const generatedSchema = inferResult?.status === "inferred" ? inferResult.schema : "";

  const tooLargeMessage = isTooLarge
    ? formatMessage(messages["The input is too large. The limit is {size}."], {
        size: formatBytes(maximumTextCharacters),
      })
    : undefined;
  const failureMessage = failed ? messages["Something went wrong. Try again."] : undefined;

  function describeInputError(source: "document" | "schema"): string | undefined {
    if (result?.status !== "invalid" || result.source !== source) return undefined;
    return describeJsonSyntaxError(result.error, messages);
  }

  const outputLabels = {
    copy: messages.Copy,
    copied: messages.Copied,
    download: messages.Download,
    truncated: messages["Showing the first {count} characters. Copy or download the full output."],
  };

  return (
    <>
      <IosSegmentedControl
        label={messages.Mode}
        value={mode}
        options={[
          { value: "infer", label: messages.Generate },
          { value: "validate", label: messages.Validate },
        ]}
        onChange={setMode}
      />
      {mode === "infer" ? (
        <>
          <TextInputPane
            heading={messages.Samples}
            value={samples}
            placeholder={messages["Paste one JSON document, or several as JSON Lines"]}
            error={tooLargeMessage ?? failureMessage ?? describeInputError("document")}
            footer={messages["Everything runs on this device. Nothing is uploaded."]}
            action={
              <SampleButton
                label={messages.Sample}
                onClick={function loadSample() {
                  setSamples(sampleDocuments);
                }}
              />
            }
            onChange={setSamples}
          />
          <IosListSection className="px-0" header={messages.Options}>
            <ToolTextInputRow label={messages.Title} value={title} onChange={setTitle} />
            <IosSwitchRow
              label={messages["Detect formats"]}
              checked={detectFormats}
              onCheckedChange={setDetectFormats}
            />
            <IosSwitchRow
              label={messages["Enums for small sets of values"]}
              checked={detectEnums}
              onCheckedChange={setDetectEnums}
            />
            <IosSwitchRow
              label={messages["Include examples"]}
              checked={includeExamples}
              onCheckedChange={setIncludeExamples}
            />
            <IosSwitchRow
              label={messages["Forbid additional properties"]}
              checked={closedObjects}
              onCheckedChange={setClosedObjects}
            />
          </IosListSection>
          <DataOutputPane
            heading={messages.Schema}
            value={generatedSchema}
            isPending={isPending}
            locale={locale}
            fileName="schema.json"
            mimeType="application/schema+json"
            footer={
              result?.status === "inferred" && result.sampleCount > 1
                ? formatMessage(messages["Inferred from {count} samples."], {
                    count: numberFormat.format(result.sampleCount),
                  })
                : undefined
            }
            labels={outputLabels}
          />
        </>
      ) : (
        <>
          <TextInputPane
            heading={messages.Schema}
            value={schema}
            placeholder={messages["Paste a JSON Schema"]}
            error={tooLargeMessage ?? describeInputError("schema")}
            action={
              generatedSchema && generatedSchema !== schema ? (
                <button
                  type="button"
                  className={iosChipButtonClassName}
                  onClick={function useGeneratedSchema() {
                    setSchema(generatedSchema);
                  }}
                >
                  {messages["Use Generated Schema"]}
                </button>
              ) : undefined
            }
            onChange={setSchema}
          />
          <TextInputPane
            heading={messages.Document}
            value={document}
            placeholder={messages["Paste the JSON document to validate"]}
            error={failureMessage ?? describeInputError("document")}
            footer={messages["Everything runs on this device. Nothing is uploaded."]}
            onChange={setDocument}
          />
          {result?.status === "validated" ? (
            <div
              aria-live="polite"
              aria-busy={isPending}
              className="flex flex-col transition-opacity duration-200 aria-busy:opacity-60 motion-reduce:transition-none"
            >
              {result.errors.length === 0 ? (
                <Text className="flex items-center gap-1.5 px-5 text-ios-subheadline font-semibold text-ios-green [&_svg]:size-4.5">
                  <CheckCircleIcon aria-hidden="true" />
                  {messages["The document is valid."]}
                </Text>
              ) : (
                <IosListSection
                  className="px-0"
                  header={
                    result.errors.length === 1
                      ? messages["1 problem"]
                      : formatMessage(messages["{count} problems"], {
                          count: numberFormat.format(result.errors.length),
                        })
                  }
                  footer={
                    result.errors.length > maximumShownErrors
                      ? formatMessage(messages["Showing the first {count} problems."], {
                          count: numberFormat.format(maximumShownErrors),
                        })
                      : undefined
                  }
                >
                  {result.errors.slice(0, maximumShownErrors).map(function renderError(error) {
                    const message = describeSchemaViolation(error.violation, messages);
                    return (
                      <IosValueRow
                        key={`${error.instancePath} ${message}`}
                        label={error.instancePath ? error.instancePath : messages.Root}
                        monospaceLabel
                        status="negative"
                        value={message}
                      />
                    );
                  })}
                </IosListSection>
              )}
            </div>
          ) : null}
        </>
      )}
    </>
  );
}
