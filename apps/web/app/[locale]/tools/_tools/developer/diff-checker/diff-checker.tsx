"use client";
import type * as React from "react";

import { Text } from "@workspace/ui/components/text";
import { useState } from "react";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { DiffCheckerMessageKey } from "./diff-checker-messages";
import type { DiffDocument } from "./diff-input-pane";
import type { DiffGranularity, DiffRequest, DiffResult } from "./diff-run";

import { iosChipButtonClassName } from "../../../../../../components/ios/ios-button-styles";
import { IosListSection } from "../../../../../../components/ios/ios-list-section";
import { IosSegmentedControl } from "../../../../../../components/ios/ios-segmented-control";
import { IosSwitchRow } from "../../../../../../components/ios/ios-switch-row";
import { ToolCopyButton } from "../../../../../../components/tools/tool-copy-button";
import { formatMessage } from "../../../../../../components/tools/tool-messages";
import { useDebouncedRequest } from "../../../../../../lib/tools/use-debounced-value";
import { useTimedWorkerComputation } from "../encoding-shared/use-timed-worker-computation";
import { collapseDisplayRows } from "./collapse-display-rows";
import { DiffInputPane } from "./diff-input-pane";
import { DiffSideBySide } from "./diff-side-by-side";
import { DiffUnified } from "./diff-unified";

interface DiffCheckerProps {
  readonly messages: ToolMessages<DiffCheckerMessageKey>;
}

type DiffView = "side-by-side" | "unified";

const diffTimeoutMilliseconds = 20_000;
const emptyOriginal: DiffDocument = { name: "original.txt", text: "" };
const emptyModified: DiffDocument = { name: "modified.txt", text: "" };

function createDiffWorker() {
  return new Worker(new URL("./diff-worker.ts", import.meta.url), { type: "module" });
}

async function loadDiffFallback() {
  const { computeDiff } = await import("./diff-run");
  return computeDiff;
}

export function DiffChecker({ messages }: DiffCheckerProps): React.JSX.Element {
  const [original, setOriginal] = useState(emptyOriginal);
  const [modified, setModified] = useState(emptyModified);
  const [granularity, setGranularity] = useState<DiffGranularity>("word");
  const [ignoreWhitespace, setIgnoreWhitespace] = useState(false);
  const [ignoreCase, setIgnoreCase] = useState(false);
  const [hideUnchanged, setHideUnchanged] = useState(false);
  const [view, setView] = useState<DiffView>("side-by-side");

  const hasInput = original.text !== "" || modified.text !== "";
  const request = useDebouncedRequest(
    hasInput
      ? ({
          granularity,
          ignoreCase,
          ignoreWhitespace,
          modified: modified.text,
          modifiedName: modified.name,
          original: original.text,
          originalName: original.name,
        } satisfies DiffRequest)
      : null,
    250,
  );
  const computation = useTimedWorkerComputation<DiffRequest, DiffResult>({
    createWorker: createDiffWorker,
    loadFallback: loadDiffFallback,
    request,
    timeoutMilliseconds: diffTimeoutMilliseconds,
  });
  const result = hasInput ? computation.response : undefined;
  const display = result ? collapseDisplayRows(result.rows, hideUnchanged) : null;

  function swapTexts() {
    setOriginal({ name: modified.name, text: modified.text });
    setModified({ name: original.name, text: original.text });
  }

  function clearTexts() {
    setOriginal(emptyOriginal);
    setModified(emptyModified);
  }

  function renderSummary() {
    if (computation.timedOut) {
      return (
        <Text as="span" role="alert" className="text-ios-red">
          {messages["The comparison took too long. Try smaller texts."]}
        </Text>
      );
    }
    if (computation.failed) {
      return (
        <Text as="span" role="alert" className="text-ios-red">
          {messages["Something went wrong. Try again."]}
        </Text>
      );
    }
    if (!result) return <Text as="span">{hasInput ? messages["Comparing…"] : ""}</Text>;
    if (result.identical) {
      return (
        <Text as="span" className="text-ios-green">
          {messages["The texts are identical."]}
        </Text>
      );
    }
    return (
      <Text as="span" className="tabular-nums">
        {formatMessage(messages["{added} added · {removed} removed · {unchanged} unchanged"], {
          added: `+${result.added.toLocaleString()}`,
          removed: `−${result.removed.toLocaleString()}`,
          unchanged: result.unchanged.toLocaleString(),
        })}
      </Text>
    );
  }

  return (
    <div className="flex flex-col gap-6">
      <div className="grid gap-6 lg:grid-cols-2">
        <DiffInputPane
          heading={messages.Original}
          placeholder={messages["Paste the original text."]}
          document={original}
          messages={messages}
          onChange={setOriginal}
        />
        <DiffInputPane
          heading={messages.Modified}
          placeholder={messages["Paste the changed text."]}
          document={modified}
          messages={messages}
          onChange={setModified}
        />
      </div>
      <div className="flex flex-wrap gap-2 px-1">
        <button type="button" className={iosChipButtonClassName} onClick={swapTexts}>
          {messages.Swap}
        </button>
        <button
          type="button"
          disabled={!hasInput}
          className={iosChipButtonClassName}
          onClick={clearTexts}
        >
          {messages.Clear}
        </button>
      </div>
      <IosListSection className="px-0" header={messages.Options}>
        <li className="flex flex-col gap-2 px-4 py-3">
          <Text as="span" className="text-ios-body text-ios-label">
            {messages["Compare by"]}
          </Text>
          <IosSegmentedControl
            label={messages["Compare by"]}
            value={granularity}
            options={[
              { label: messages.Line, value: "line" },
              { label: messages.Word, value: "word" },
              { label: messages.Character, value: "character" },
            ]}
            onChange={setGranularity}
          />
        </li>
        <IosSwitchRow
          label={messages["Ignore whitespace"]}
          checked={ignoreWhitespace}
          onCheckedChange={setIgnoreWhitespace}
        />
        <IosSwitchRow
          label={messages["Ignore case"]}
          checked={ignoreCase}
          onCheckedChange={setIgnoreCase}
        />
        <IosSwitchRow
          label={messages["Hide unchanged lines"]}
          checked={hideUnchanged}
          onCheckedChange={setHideUnchanged}
        />
      </IosListSection>
      {hasInput ? (
        <section aria-label={messages.Differences} className="flex flex-col gap-3">
          <div className="flex flex-wrap items-center justify-between gap-3 px-1">
            <IosSegmentedControl
              className="w-full sm:w-auto sm:min-w-72"
              label={messages.View}
              value={view}
              options={[
                { label: messages["Side by side"], value: "side-by-side" },
                { label: messages.Unified, value: "unified" },
              ]}
              onChange={setView}
            />
            {result && !result.identical ? (
              <ToolCopyButton
                label={messages["Copy patch"]}
                copiedLabel={messages.Copied}
                value={result.patch}
              />
            ) : null}
          </div>
          <div aria-live="polite" className="px-5 text-ios-footnote text-ios-secondary-label">
            {renderSummary()}
          </div>
          {display && display.items.length > 0 && !(result?.identical ?? false) ? (
            view === "side-by-side" ? (
              <DiffSideBySide items={display.items} messages={messages} />
            ) : (
              <DiffUnified items={display.items} messages={messages} />
            )
          ) : null}
          {display?.truncated === true ? (
            <Text as="p" className="px-5 text-ios-footnote text-ios-secondary-label">
              {formatMessage(messages["Showing the first {count} lines."], {
                count: display.items.length.toLocaleString(),
              })}
            </Text>
          ) : null}
        </section>
      ) : null}
    </div>
  );
}
