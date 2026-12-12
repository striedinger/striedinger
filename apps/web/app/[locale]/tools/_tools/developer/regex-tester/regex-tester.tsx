"use client";
import type * as React from "react";

import { Text } from "@workspace/ui/components/text";
import { cn } from "@workspace/ui/lib/utils";
import { useId, useState } from "react";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { RegexLibraryEntry } from "./regex-library";
import type { RegexMode, RegexRequest, RegexResult } from "./regex-run";
import type { RegexTesterMessageKey } from "./regex-tester-messages";

import { IosListSection } from "../../../../../../components/ios/ios-list-section";
import { IosSegmentedControl } from "../../../../../../components/ios/ios-segmented-control";
import { IosSwitchRow } from "../../../../../../components/ios/ios-switch-row";
import { ToolCopyButton } from "../../../../../../components/tools/tool-copy-button";
import { formatMessage } from "../../../../../../components/tools/tool-messages";
import { ToolSelectRow } from "../../../../../../components/tools/tool-select-row";
import { ToolTextInputRow } from "../../../../../../components/tools/tool-text-input-row";
import { ToolTextPane } from "../../../../../../components/tools/tool-text-pane";
import { useDebouncedRequest } from "../../../../../../lib/tools/use-debounced-value";
import { useTimedWorkerComputation } from "../encoding-shared/use-timed-worker-computation";
import { RegexEscapeHelper } from "./regex-escape-helper";
import { explainRegex } from "./regex-explain";
import { RegexExplanation } from "./regex-explanation";
import { RegexFlagToggles } from "./regex-flag-toggles";
import { RegexHighlightedText } from "./regex-highlighted-text";
import { regexLibrary } from "./regex-library";
import { RegexLibraryPicker } from "./regex-library-picker";
import { RegexMatchList } from "./regex-match-list";

interface RegexTesterProps {
  readonly messages: ToolMessages<RegexTesterMessageKey>;
}

const maximumTextLength = 500_000;
const regexTimeoutMilliseconds = 2_000;
const defaultEntry = regexLibrary[0];
const librarySamples = new Set(
  regexLibrary.map(function readSample(entry) {
    return entry.sample;
  }),
);

function createRegexWorker() {
  return new Worker(new URL("./regex-worker.ts", import.meta.url), { type: "module" });
}

async function loadRegexFallback() {
  const { runRegex } = await import("./regex-run");
  return runRegex;
}

function describeMatchCount(count: number, messages: ToolMessages<RegexTesterMessageKey>) {
  if (count === 0) return messages["No matches"];
  if (count === 1) return messages["1 match"];
  return formatMessage(messages["{count} matches"], { count: count.toLocaleString() });
}

function readGroupOptions(pattern: string, messages: ToolMessages<RegexTesterMessageKey>) {
  const options = [{ label: messages["Whole match"], value: "0" }];
  for (const token of explainRegex(pattern)) {
    if (token.kind === "group-capture") {
      options.push({
        label: formatMessage(messages["Group {value}"], { value: token.value }),
        value: token.value,
      });
    } else if (token.kind === "group-named") {
      options.push({ label: `${token.maximum} <${token.value}>`, value: token.value });
    }
  }
  return options;
}

export function RegexTester({ messages }: RegexTesterProps): React.JSX.Element {
  const [pattern, setPattern] = useState(defaultEntry?.pattern ?? "");
  const [flags, setFlags] = useState(defaultEntry?.flags ?? "g");
  const [text, setText] = useState(defaultEntry?.sample ?? "");
  const [mode, setMode] = useState<RegexMode>("match");
  const [replacement, setReplacement] = useState("");
  const [extractGroup, setExtractGroup] = useState("0");
  const [uniqueExtracted, setUniqueExtracted] = useState(false);
  const [sortExtracted, setSortExtracted] = useState(false);
  const patternId = useId();

  const groupOptions = readGroupOptions(pattern, messages);
  const selectedGroup = groupOptions.some(function isSelected(option: {
    readonly label: string;
    readonly value: string;
  }) {
    return option.value === extractGroup;
  })
    ? extractGroup
    : "0";

  const request = useDebouncedRequest(
    {
      extractGroup: selectedGroup,
      flags,
      mode,
      pattern,
      replacement,
      sortExtracted,
      text,
      uniqueExtracted,
    } satisfies RegexRequest,
    200,
  );
  const computation = useTimedWorkerComputation<RegexRequest, RegexResult>({
    createWorker: createRegexWorker,
    loadFallback: loadRegexFallback,
    request,
    timeoutMilliseconds: regexTimeoutMilliseconds,
  });
  const result = computation.timedOut || computation.failed ? undefined : computation.response;
  const tokens = explainRegex(pattern);

  function pickLibraryEntry(entry: RegexLibraryEntry) {
    setPattern(entry.pattern);
    setFlags(entry.flags);
    if (!text || librarySamples.has(text)) setText(entry.sample);
  }

  function renderStatus() {
    if (computation.timedOut) {
      return (
        <Text as="span" role="alert" className="text-ios-red">
          {
            messages[
              "The pattern took too long and was stopped. It may backtrack catastrophically."
            ]
          }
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
    if (result?.status === "error") {
      return (
        <Text as="span" role="alert" className="text-ios-red">
          {formatMessage(messages["The pattern is not valid: {message}"], {
            message: result.message,
          })}
        </Text>
      );
    }
    if (!result) return <Text as="span">{messages["Matching…"]}</Text>;
    return (
      <Text as="span" aria-live="polite">
        {describeMatchCount(result.matchCount, messages)}
        {result.truncated
          ? ` · ${formatMessage(messages["Showing the first {count} matches."], {
              count: result.matches.length.toLocaleString(),
            })}`
          : ""}
      </Text>
    );
  }

  const okResult = result?.status === "ok" ? result : null;
  const isInvalid = result?.status === "error" || computation.timedOut;

  return (
    <div className="flex flex-col gap-6">
      <IosListSection className="px-0" header={messages.Pattern} footer={renderStatus()}>
        <li className="flex items-center gap-1 px-4 py-3 font-mono text-ios-body">
          <span aria-hidden="true" className="text-ios-tertiary-label">
            /
          </span>
          <label htmlFor={patternId} className="sr-only">
            {messages["Regular expression"]}
          </label>
          <input
            id={patternId}
            value={pattern}
            spellCheck={false}
            autoCapitalize="none"
            autoCorrect="off"
            autoComplete="off"
            aria-invalid={isInvalid || undefined}
            className={cn(
              "min-w-0 flex-1 bg-transparent caret-ios-tint outline-none",
              isInvalid ? "text-ios-red" : "text-ios-label",
            )}
            onChange={function updatePattern(event: {
              readonly currentTarget: { readonly value: string };
            }) {
              setPattern(event.currentTarget.value);
            }}
          />
          <span aria-hidden="true" className="text-ios-tertiary-label">
            /{flags}
          </span>
          <ToolCopyButton
            label={messages.Copy}
            copiedLabel={messages.Copied}
            value={`/${pattern}/${flags}`}
          />
        </li>
      </IosListSection>
      <RegexFlagToggles flags={flags} messages={messages} onChange={setFlags} />
      <RegexLibraryPicker messages={messages} onPick={pickLibraryEntry} />
      <IosSegmentedControl
        label={messages.Mode}
        value={mode}
        options={[
          { label: messages.Match, value: "match" },
          { label: messages.Replace, value: "replace" },
          { label: messages.Split, value: "split" },
          { label: messages.Extract, value: "extract" },
        ]}
        onChange={setMode}
      />
      <ToolTextPane
        heading={messages["Test text"]}
        value={text}
        placeholder={messages["Paste or type text to test against the pattern."]}
        maxLength={maximumTextLength}
        monospace
        onChange={setText}
      />
      {mode === "replace" ? (
        <IosListSection
          className="px-0"
          footer={messages["Use $1 or $<name> to insert groups, $& for the whole match."]}
        >
          <ToolTextInputRow
            label={messages.Replacement}
            value={replacement}
            onChange={setReplacement}
            monospace
          />
        </IosListSection>
      ) : null}
      {mode === "extract" ? (
        <IosListSection className="px-0">
          <ToolSelectRow
            label={messages["Group to extract"]}
            value={selectedGroup}
            options={groupOptions}
            onChange={setExtractGroup}
          />
          <IosSwitchRow
            label={messages["Unique values"]}
            checked={uniqueExtracted}
            onCheckedChange={setUniqueExtracted}
          />
          <IosSwitchRow
            label={messages["Sort values"]}
            checked={sortExtracted}
            onCheckedChange={setSortExtracted}
          />
        </IosListSection>
      ) : null}
      {okResult?.output !== null && okResult?.output !== undefined && mode !== "match" ? (
        <ToolTextPane
          heading={messages.Result}
          value={okResult.output}
          monospace
          action={
            <ToolCopyButton
              label={messages.Copy}
              copiedLabel={messages.Copied}
              value={okResult.output}
            />
          }
        />
      ) : null}
      {okResult?.parts && mode === "split" ? (
        <ToolTextPane
          heading={`${messages.Parts} (${okResult.parts.length.toLocaleString()})`}
          value={okResult.parts.join("\n")}
          monospace
          action={
            <ToolCopyButton
              label={messages.Copy}
              copiedLabel={messages.Copied}
              value={okResult.parts.join("\n")}
            />
          }
        />
      ) : null}
      {okResult && okResult.matches.length > 0 ? (
        <>
          <RegexHighlightedText
            heading={messages["Highlighted matches"]}
            matches={okResult.matches}
            text={request.text}
          />
          <RegexMatchList matches={okResult.matches} messages={messages} />
        </>
      ) : null}
      {tokens.length > 0 ? (
        <RegexExplanation flags={flags} messages={messages} tokens={tokens} />
      ) : null}
      <RegexEscapeHelper
        messages={messages}
        onInsert={function insertEscaped(escaped) {
          setPattern(`${pattern}${escaped}`);
        }}
      />
    </div>
  );
}
