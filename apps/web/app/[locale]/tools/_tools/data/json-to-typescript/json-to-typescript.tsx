"use client";
import type * as React from "react";

import { useState } from "react";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { TypeScriptOptions } from "./generate-typescript";
import type { JsonToTypeScriptMessageKey } from "./json-to-typescript-messages";
import type { TypeScriptRequest, TypeScriptResponse } from "./process-typescript";

import { IosListSection } from "../../../../../../components/ios/ios-list-section";
import { IosSegmentedControl } from "../../../../../../components/ios/ios-segmented-control";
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
import { SampleButton } from "../shared/sample-button";
import { TextInputPane } from "../shared/text-input-pane";
import { useWorkerComputation } from "../shared/use-worker-computation";

interface JsonToTypeScriptProps {
  readonly locale: string;
  readonly messages: ToolMessages<JsonToTypeScriptMessageKey>;
}

const sample = `{
  "id": 42,
  "name": "Ada Lovelace",
  "email": "ada@example.com",
  "tags": ["math", "poetry"],
  "address": { "city": "London", "postcode": null },
  "orders": [
    { "id": "A-1", "total": 19.99, "items": [{ "sku": "PEN", "quantity": 2 }] },
    { "id": "A-2", "total": 5, "giftNote": "Happy birthday", "items": [] }
  ]
}`;

function createTypeScriptWorker() {
  return new Worker(new URL("./json-to-typescript-worker.ts", import.meta.url), { type: "module" });
}

async function loadProcessTypeScript() {
  return (await import("./process-typescript")).processTypeScript;
}

export function JsonToTypeScript({ locale, messages }: JsonToTypeScriptProps): React.JSX.Element {
  const [input, setInput] = useState("");
  const [rootName, setRootName] = useState("Root");
  const [output, setOutput] = useState<TypeScriptOptions["output"]>("typescript");
  const [declaration, setDeclaration] = useState<TypeScriptOptions["declaration"]>("interface");
  const [exportTypes, setExportTypes] = useState(true);
  const [readonly, setReadonly] = useState(false);
  const [optionalProperties, setOptionalProperties] = useState(true);
  const debouncedInput = useDebouncedValue(input, 300);
  const isTooLarge = debouncedInput.length > maximumTextCharacters;
  const request: TypeScriptRequest | null =
    debouncedInput.trim() && !isTooLarge
      ? {
          input: debouncedInput,
          options: { rootName, output, declaration, exportTypes, readonly, optionalProperties },
        }
      : null;
  const { failed, isPending, response } = useWorkerComputation<
    TypeScriptRequest,
    TypeScriptResponse
  >({
    createWorker: createTypeScriptWorker,
    loadFallback: loadProcessTypeScript,
    request,
  });
  const result = request ? response : undefined;

  const error = isTooLarge
    ? formatMessage(messages["The input is too large. The limit is {size}."], {
        size: formatBytes(maximumTextCharacters),
      })
    : failed
      ? messages["Something went wrong. Try again."]
      : result?.status === "invalid"
        ? describeJsonSyntaxError(result.error, messages)
        : undefined;

  return (
    <>
      <TextInputPane
        heading={messages.Input}
        value={input}
        placeholder={messages["Paste one JSON document, or several as JSON Lines"]}
        error={error}
        footer={messages["Everything runs on this device. Nothing is uploaded."]}
        action={
          <SampleButton
            label={messages.Sample}
            onClick={function loadSample() {
              setInput(sample);
            }}
          />
        }
        onChange={setInput}
      />
      <IosSegmentedControl
        label={messages.Output}
        value={output}
        options={[
          { value: "typescript", label: "TypeScript" },
          { value: "zod", label: "Zod" },
        ]}
        onChange={setOutput}
      />
      <IosListSection className="px-0" header={messages.Options}>
        <ToolTextInputRow
          label={messages["Root type name"]}
          value={rootName}
          monospace
          onChange={setRootName}
        />
        {output === "typescript" ? (
          <ToolSelectRow
            label={messages.Declarations}
            value={declaration}
            options={[
              { value: "interface", label: messages.Interfaces },
              { value: "type", label: messages["Type aliases"] },
            ]}
            onChange={setDeclaration}
          />
        ) : null}
        <IosSwitchRow
          label={messages["Export types"]}
          checked={exportTypes}
          onCheckedChange={setExportTypes}
        />
        <IosSwitchRow
          label={messages["Readonly properties"]}
          checked={readonly}
          onCheckedChange={setReadonly}
        />
        <IosSwitchRow
          label={messages["Optional when missing in some samples"]}
          checked={optionalProperties}
          onCheckedChange={setOptionalProperties}
        />
      </IosListSection>
      <DataOutputPane
        heading={messages.Output}
        value={result?.status === "valid" ? result.code : ""}
        isPending={isPending}
        locale={locale}
        fileName={output === "zod" ? "schema.ts" : "types.ts"}
        mimeType="text/plain"
        footer={
          result?.status === "valid" && result.sampleCount > 1
            ? formatMessage(messages["Inferred from {count} samples."], {
                count: getNumberFormat(locale, {}).format(result.sampleCount),
              })
            : undefined
        }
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
