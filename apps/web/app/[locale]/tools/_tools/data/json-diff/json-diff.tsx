"use client";
import type * as React from "react";

import { CheckCircleIcon } from "@workspace/icons/check-circle-icon";
import { Text } from "@workspace/ui/components/text";
import { cn } from "@workspace/ui/lib/utils";
import { useState } from "react";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { JsonSyntaxError } from "../shared/parse-json-document";
import type { JsonDiffMessageKey } from "./json-diff-messages";
import type { JsonDiffRequest, JsonDiffResponse } from "./process-json-diff";

import { IosListSection } from "../../../../../../components/ios/ios-list-section";
import { IosSegmentedControl } from "../../../../../../components/ios/ios-segmented-control";
import { IosSwitchRow } from "../../../../../../components/ios/ios-switch-row";
import { formatMessage } from "../../../../../../components/tools/tool-messages";
import { ToolNumberRow } from "../../../../../../components/tools/tool-number-row";
import { formatBytes } from "../../../../../../lib/format-bytes";
import { getNumberFormat } from "../../../../../../lib/intl-cache";
import { useDebouncedValue } from "../../../../../../lib/tools/use-debounced-value";
import { DataOutputPane } from "../shared/data-output-pane";
import { describeJsonSyntaxError } from "../shared/json-error-messages";
import { maximumTextCharacters } from "../shared/limits";
import { SampleButton } from "../shared/sample-button";
import { TextInputPane } from "../shared/text-input-pane";
import { useWorkerComputation } from "../shared/use-worker-computation";
import { JsonDiffChangeList } from "./json-diff-change-list";
import { jsonDiffSampleAfter, jsonDiffSampleBefore } from "./json-diff-samples";
import { JsonLinePane } from "./json-line-pane";

interface JsonDiffProps {
  readonly locale: string;
  readonly messages: ToolMessages<JsonDiffMessageKey>;
}

type DiffView = "changes" | "patch" | "side-by-side";

function createJsonDiffWorker() {
  return new Worker(new URL("./json-diff-worker.ts", import.meta.url), { type: "module" });
}

async function loadJsonDiff() {
  return (await import("./process-json-diff")).processJsonDiff;
}

export function JsonDiff({ locale, messages }: JsonDiffProps): React.JSX.Element {
  const [before, setBefore] = useState("");
  const [after, setAfter] = useState("");
  const [ignoreArrayOrder, setIgnoreArrayOrder] = useState(false);
  const [numericTolerance, setNumericTolerance] = useState(0);
  const [view, setView] = useState<DiffView>("changes");
  const debouncedBefore = useDebouncedValue(before, 300);
  const debouncedAfter = useDebouncedValue(after, 300);
  const isTooLarge =
    debouncedBefore.length > maximumTextCharacters || debouncedAfter.length > maximumTextCharacters;
  const request: JsonDiffRequest | null =
    debouncedBefore.trim() && debouncedAfter.trim() && !isTooLarge
      ? {
          before: debouncedBefore,
          after: debouncedAfter,
          ignoreArrayOrder,
          numericTolerance: Number.isFinite(numericTolerance) ? Math.abs(numericTolerance) : 0,
        }
      : null;
  const { failed, isPending, response } = useWorkerComputation<JsonDiffRequest, JsonDiffResponse>({
    createWorker: createJsonDiffWorker,
    loadFallback: loadJsonDiff,
    request,
  });
  const result = request ? response : undefined;
  const numberFormat = getNumberFormat(locale, {});
  const tooLargeMessage = isTooLarge
    ? formatMessage(messages["The input is too large. The limit is {size}."], {
        size: formatBytes(maximumTextCharacters),
      })
    : undefined;

  function describeError(error: JsonSyntaxError | undefined) {
    return error ? describeJsonSyntaxError(error, messages) : undefined;
  }

  const total =
    result?.status === "valid"
      ? result.counts.added + result.counts.removed + result.counts.changed
      : 0;

  return (
    <div className="flex flex-col gap-6">
      <div className="grid gap-6 lg:grid-cols-2 lg:gap-5">
        <TextInputPane
          heading={messages.Original}
          value={before}
          placeholder={messages["Paste the original JSON"]}
          error={
            tooLargeMessage ??
            (result?.status === "invalid" ? describeError(result.beforeError) : undefined)
          }
          footer={messages["Everything runs on this device. Nothing is uploaded."]}
          action={
            <SampleButton
              label={messages.Sample}
              onClick={function loadSamples() {
                setBefore(jsonDiffSampleBefore);
                setAfter(jsonDiffSampleAfter);
              }}
            />
          }
          onChange={setBefore}
        />
        <TextInputPane
          heading={messages.Modified}
          value={after}
          placeholder={messages["Paste the modified JSON"]}
          error={result?.status === "invalid" ? describeError(result.afterError) : undefined}
          onChange={setAfter}
        />
      </div>
      <IosListSection className="px-0" header={messages.Options}>
        <IosSwitchRow
          label={messages["Ignore array order"]}
          checked={ignoreArrayOrder}
          onCheckedChange={setIgnoreArrayOrder}
        />
        <ToolNumberRow
          label={messages["Numeric tolerance"]}
          value={numericTolerance}
          min={0}
          step="any"
          onChange={setNumericTolerance}
        />
      </IosListSection>
      {failed ? (
        <Text role="alert" className="px-5 text-ios-footnote text-ios-red">
          {messages["Something went wrong. Try again."]}
        </Text>
      ) : null}
      {result?.status === "valid" ? (
        <section
          aria-busy={isPending}
          className="flex flex-col gap-4 transition-opacity duration-200 aria-busy:opacity-60 motion-reduce:transition-none"
        >
          <Text
            aria-live="polite"
            className={cn(
              "flex items-center gap-1.5 px-5 text-ios-subheadline font-semibold [&_svg]:size-4.5",
              total === 0 ? "text-ios-green" : "text-ios-label",
            )}
          >
            {total === 0 ? <CheckCircleIcon aria-hidden="true" /> : null}
            {total === 0
              ? messages["The documents are equal."]
              : formatMessage(messages["{added} added, {removed} removed, {changed} changed"], {
                  added: numberFormat.format(result.counts.added),
                  removed: numberFormat.format(result.counts.removed),
                  changed: numberFormat.format(result.counts.changed),
                })}
          </Text>
          <IosSegmentedControl
            label={messages.View}
            value={view}
            options={[
              { value: "changes", label: messages.Changes },
              { value: "side-by-side", label: messages["Side by Side"] },
              { value: "patch", label: messages["JSON Patch"] },
            ]}
            onChange={setView}
          />
          {view === "changes" && result.rows.length > 0 ? (
            <div className="flex flex-col">
              <JsonDiffChangeList messages={messages} rows={result.rows} />
              {result.rows.length < total ? (
                <Text className="px-5 pt-2 text-ios-footnote text-ios-secondary-label">
                  {formatMessage(messages["Showing the first {count} changes."], {
                    count: numberFormat.format(result.rows.length),
                  })}
                </Text>
              ) : null}
            </div>
          ) : null}
          {view === "side-by-side" ? (
            <div className="flex flex-col">
              <div className="grid gap-5 lg:grid-cols-2">
                <JsonLinePane heading={messages.Original} lines={result.beforeLines} />
                <JsonLinePane heading={messages.Modified} lines={result.afterLines} />
              </div>
              {result.linesTruncated ? (
                <Text className="px-5 pt-2 text-ios-footnote text-ios-secondary-label">
                  {formatMessage(messages["Showing the first {count} lines."], {
                    count: numberFormat.format(5_000),
                  })}
                </Text>
              ) : null}
            </div>
          ) : null}
          {view === "patch" ? (
            <DataOutputPane
              heading={messages["JSON Patch"]}
              value={result.patch}
              locale={locale}
              fileName="patch.json"
              mimeType="application/json-patch+json"
              labels={{
                copy: messages.Copy,
                copied: messages.Copied,
                download: messages.Download,
                truncated:
                  messages[
                    "Showing the first {count} characters. Copy or download the full output."
                  ],
              }}
            />
          ) : null}
        </section>
      ) : null}
    </div>
  );
}
