"use client";
import type * as React from "react";

import { ChevronDownIcon } from "@workspace/icons/chevron-down-icon";
import { ChevronUpIcon } from "@workspace/icons/chevron-up-icon";
import { Text } from "@workspace/ui/components/text";
import { cn } from "@workspace/ui/lib/utils";
import { useEffect, useEffectEvent, useRef, useState } from "react";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { FindReplaceMessageKey } from "./find-replace-messages";
import type { FindOptions, FindReplaceReply, FindReplaceRequest } from "./search-text";

import { iosChipButtonClassName } from "../../../../../../components/ios/ios-button-styles";
import { IosGroupedPane } from "../../../../../../components/ios/ios-grouped-pane";
import { IosListSection } from "../../../../../../components/ios/ios-list-section";
import { IosSwitchRow } from "../../../../../../components/ios/ios-switch-row";
import { ToolCopyButton } from "../../../../../../components/tools/tool-copy-button";
import { formatMessage } from "../../../../../../components/tools/tool-messages";
import { ToolTextInputRow } from "../../../../../../components/tools/tool-text-input-row";
import { ToolTextPane } from "../../../../../../components/tools/tool-text-pane";
import { getNumberFormat } from "../../../../../../lib/intl-cache";
import { useDebouncedValue } from "../../../../../../lib/tools/use-debounced-value";
import { MatchHighlighter } from "./match-highlighter";
import { maximumListedMatches, replaceMatches, runFindReplace } from "./search-text";

interface FindReplaceProps {
  readonly locale: string;
  readonly messages: ToolMessages<FindReplaceMessageKey>;
}

type RegexSearchState =
  | { readonly status: "idle" }
  | { readonly request: FindReplaceRequest; readonly status: "timeout" }
  | {
      readonly reply: FindReplaceReply;
      readonly request: FindReplaceRequest;
      readonly status: "done";
    };

function isSameSearch(
  first: Omit<FindReplaceRequest, "id">,
  second: Omit<FindReplaceRequest, "id">,
) {
  return (
    first.text === second.text &&
    first.query === second.query &&
    first.replacement === second.replacement &&
    first.options === second.options &&
    first.preserveCase === second.preserveCase
  );
}

const regexTimeoutMilliseconds = 2_000;
const maximumInputCharacters = 2_000_000;
const navigationButtonClassName =
  "flex size-8 items-center justify-center rounded-full bg-ios-fill text-ios-tint outline-none focus-visible:ring-2 focus-visible:ring-ios-tint/50 active:opacity-60 disabled:text-ios-tertiary-label [&_svg]:size-4";

export function FindReplace({ locale, messages }: FindReplaceProps): React.JSX.Element {
  const [text, setText] = useState("");
  const [query, setQuery] = useState("");
  const [replacement, setReplacement] = useState("");
  const [options, setOptions] = useState<FindOptions>({
    caseSensitive: false,
    dotAll: false,
    multiline: true,
    useRegex: false,
    wholeWord: false,
  });
  const [preserveCase, setPreserveCase] = useState(false);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [regexSearch, setRegexSearch] = useState<RegexSearchState>({ status: "idle" });
  const workerRef = useRef<Worker | null>(null);
  const requestIdRef = useRef(0);
  const lastReplyIdRef = useRef(0);
  const pendingRequestRef = useRef<FindReplaceRequest | null>(null);
  const searchText = useDebouncedValue(text, 150);
  const searchQuery = useDebouncedValue(query, 150);
  const searchReplacement = useDebouncedValue(replacement, 150);
  const search = {
    options,
    preserveCase,
    query: searchQuery,
    replacement: searchReplacement,
    text: searchText,
  };
  const isStale = searchText !== text;
  const integer = getNumberFormat(locale, {});

  const plainReply = options.useRegex ? undefined : runFindReplace({ ...search, id: 0 });
  const isRegexResultCurrent =
    regexSearch.status !== "idle" && isSameSearch(regexSearch.request, search);
  const reply =
    plainReply ??
    (regexSearch.status === "done" && isRegexResultCurrent ? regexSearch.reply : undefined);
  const result = search.query ? reply?.result : undefined;
  const matches = result?.status === "found" ? result.matches : [];
  const total = result?.status === "found" ? result.total : 0;
  const activeIndex = Math.min(currentIndex, Math.max(0, matches.length - 1));
  const output = search.query && reply ? reply.output : search.text;

  useEffect(function stopWorkerOnUnmount() {
    return function terminateWorker() {
      workerRef.current?.terminate();
      workerRef.current = null;
    };
  }, []);

  const applyReply = useEffectEvent(function applyReply(nextReply: FindReplaceReply) {
    lastReplyIdRef.current = nextReply.id;
    const request = pendingRequestRef.current;
    if (request && nextReply.id === request.id)
      setRegexSearch({ reply: nextReply, request, status: "done" });
  });

  const stopTimedOutSearch = useEffectEvent(function stopTimedOutSearch(requestId: number) {
    const request = pendingRequestRef.current;
    if (!request || requestId !== request.id) return;
    workerRef.current?.terminate();
    workerRef.current = null;
    setRegexSearch({ request, status: "timeout" });
  });

  const isSearchSettled = useEffectEvent(function isSearchSettled(
    nextSearch: Omit<FindReplaceRequest, "id">,
  ) {
    return regexSearch.status !== "idle" && isSameSearch(regexSearch.request, nextSearch);
  });

  useEffect(
    function searchWithRegexInWorker(): (() => void) | undefined {
      if (!options.useRegex || !searchQuery) return undefined;
      const nextSearch = {
        options,
        preserveCase,
        query: searchQuery,
        replacement: searchReplacement,
        text: searchText,
      };
      if (isSearchSettled(nextSearch)) return undefined;
      const requestId = ++requestIdRef.current;
      const request: FindReplaceRequest = { ...nextSearch, id: requestId };
      pendingRequestRef.current = request;
      if (typeof Worker === "undefined") {
        applyReply(runFindReplace(request));
        return undefined;
      }
      if (!workerRef.current) {
        const worker = new Worker(new URL("./find-replace-worker.ts", import.meta.url), {
          type: "module",
        });
        worker.addEventListener(
          "message",
          function handleReply(event: { readonly data: FindReplaceReply }) {
            applyReply(event.data);
          },
        );
        workerRef.current = worker;
      }
      workerRef.current.postMessage(request, []);
      const timeoutId = window.setTimeout(function stopSearch() {
        stopTimedOutSearch(requestId);
      }, regexTimeoutMilliseconds);
      return function cancelSearch() {
        window.clearTimeout(timeoutId);
        if (lastReplyIdRef.current !== requestId) {
          workerRef.current?.terminate();
          workerRef.current = null;
        }
      };
    },
    [options, preserveCase, searchQuery, searchReplacement, searchText],
  );

  function updateOption(name: keyof FindOptions, value: boolean) {
    setOptions(function update(current) {
      return { ...current, [name]: value };
    });
  }

  function moveTo(offset: number) {
    if (matches.length === 0) return;
    setCurrentIndex((activeIndex + offset + matches.length) % matches.length);
  }

  function replaceCurrent() {
    const match = matches[activeIndex];
    if (!match || isStale) return;
    setText(
      replaceMatches(text, [match], { preserveCase, replacement, useRegex: options.useRegex }),
    );
  }

  let status: string | undefined;
  let isError = false;
  if (result?.status === "invalid") {
    status = formatMessage(messages["Invalid regular expression: {error}"], {
      error: result.message,
    });
    isError = true;
  } else if (search.query && regexSearch.status === "timeout" && isRegexResultCurrent) {
    status = messages["The search took too long and was stopped. Try a simpler pattern."];
    isError = true;
  } else if (search.query && !reply) {
    status = messages["Searching…"];
  } else if (search.query && search.text) {
    status = total
      ? formatMessage(messages["{current} of {total}"], {
          current: integer.format(activeIndex + 1),
          total: integer.format(total),
        })
      : messages["No matches"];
  }

  return (
    <div className="grid gap-6 lg:grid-cols-2 lg:gap-5">
      <div className="flex min-w-0 flex-col gap-6">
        <IosListSection
          className="px-0"
          footer={
            options.useRegex
              ? messages[
                  "Use $1, $2, or $<name> to insert captured groups, and $& for the whole match."
                ]
              : undefined
          }
        >
          <ToolTextInputRow
            label={messages.Find}
            value={query}
            monospace={options.useRegex}
            onChange={setQuery}
          />
          <ToolTextInputRow
            label={messages["Replace with"]}
            value={replacement}
            monospace={options.useRegex}
            onChange={setReplacement}
          />
        </IosListSection>
        <div className="flex flex-wrap items-center justify-between gap-3 px-1">
          <Text
            aria-live="polite"
            className={cn(
              "min-w-0 text-ios-footnote tabular-nums",
              isError ? "text-ios-red" : "text-ios-secondary-label",
            )}
          >
            {status ?? "\u00A0"}
          </Text>
          <div className="flex items-center gap-2">
            <button
              type="button"
              aria-label={messages["Previous match"]}
              disabled={matches.length < 2}
              className={navigationButtonClassName}
              onClick={function showPrevious() {
                moveTo(-1);
              }}
            >
              <ChevronUpIcon strokeWidth={2.5} aria-hidden="true" />
            </button>
            <button
              type="button"
              aria-label={messages["Next match"]}
              disabled={matches.length < 2}
              className={navigationButtonClassName}
              onClick={function showNext() {
                moveTo(1);
              }}
            >
              <ChevronDownIcon strokeWidth={2.5} aria-hidden="true" />
            </button>
            <button
              type="button"
              className={iosChipButtonClassName}
              disabled={matches.length === 0 || isStale}
              onClick={replaceCurrent}
            >
              {messages.Replace}
            </button>
            <button
              type="button"
              className={iosChipButtonClassName}
              disabled={total === 0 || isStale || output === text}
              onClick={function replaceAll() {
                setText(output);
              }}
            >
              {messages["Replace All"]}
            </button>
          </div>
        </div>
        <IosListSection className="px-0" header={messages.Options}>
          <IosSwitchRow
            label={messages["Regular expression"]}
            checked={options.useRegex}
            onCheckedChange={function setUseRegex(value) {
              updateOption("useRegex", value);
            }}
          />
          <IosSwitchRow
            label={messages["Match case"]}
            checked={options.caseSensitive}
            onCheckedChange={function setCaseSensitive(value) {
              updateOption("caseSensitive", value);
            }}
          />
          <IosSwitchRow
            label={messages["Whole word"]}
            checked={options.wholeWord}
            onCheckedChange={function setWholeWord(value) {
              updateOption("wholeWord", value);
            }}
          />
          <IosSwitchRow
            label={messages["Preserve case"]}
            checked={preserveCase}
            onCheckedChange={setPreserveCase}
          />
          {options.useRegex ? (
            <>
              <IosSwitchRow
                label={messages["^ and $ match each line"]}
                checked={options.multiline}
                onCheckedChange={function setMultiline(value) {
                  updateOption("multiline", value);
                }}
              />
              <IosSwitchRow
                label={messages["Dot matches line breaks"]}
                checked={options.dotAll}
                onCheckedChange={function setDotAll(value) {
                  updateOption("dotAll", value);
                }}
              />
            </>
          ) : null}
        </IosListSection>
        <ToolTextPane
          heading={messages.Text}
          value={text}
          maxLength={maximumInputCharacters}
          placeholder={messages["Paste text to search"]}
          onChange={setText}
        />
      </div>
      <div className="flex min-w-0 flex-col gap-6">
        <IosGroupedPane
          heading={messages.Matches}
          headingId="find-replace-matches-heading"
          footer={
            total > maximumListedMatches ? (
              <Text className="text-ios-footnote text-ios-secondary-label">
                {formatMessage(messages["Highlighting the first {count} matches."], {
                  count: integer.format(maximumListedMatches),
                })}
              </Text>
            ) : undefined
          }
        >
          <MatchHighlighter
            label={messages.Matches}
            text={search.text}
            matches={matches}
            currentIndex={activeIndex}
          />
        </IosGroupedPane>
        <ToolTextPane
          heading={messages.Output}
          value={output}
          action={
            <ToolCopyButton label={messages.Copy} copiedLabel={messages.Copied} value={output} />
          }
          footer={
            <Text className="text-ios-footnote text-ios-secondary-label">
              {messages["Everything runs on this device. Nothing is uploaded."]}
            </Text>
          }
        />
      </div>
    </div>
  );
}
