"use client";
import type * as React from "react";

import { Text } from "@workspace/ui/components/text";
import { cn } from "@workspace/ui/lib/utils";
import { useState } from "react";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { PdfOutput } from "../documents-shared/pdf-output";
import type { PdfSource } from "../documents-shared/read-pdf-source";
import type { Redaction } from "./find-redactions";
import type { PdfRedactMessageKey } from "./pdf-redact-messages";
import type { ViewRect } from "./redaction-geometry";

import {
  iosChipButtonClassName,
  iosFilledButtonClassName,
} from "../../../../../../components/ios/ios-button-styles";
import { IosFloatingActionBar } from "../../../../../../components/ios/ios-floating-action-bar";
import { IosListSection } from "../../../../../../components/ios/ios-list-section";
import { IosSwitchRow } from "../../../../../../components/ios/ios-switch-row";
import { formatMessage } from "../../../../../../components/tools/tool-messages";
import { ToolSliderRow } from "../../../../../../components/tools/tool-slider-row";
import { ToolTextInputRow } from "../../../../../../components/tools/tool-text-input-row";
import { PageStepper } from "../documents-shared/page-stepper";
import { createPdfOutput, downloadPdfOutput } from "../documents-shared/pdf-output";
import { PdfResultSection } from "../documents-shared/pdf-result-section";
import { PdfSourceSection } from "../documents-shared/pdf-source-section";
import { usePdfPageSizes } from "../documents-shared/use-pdf-page-sizes";
import { usePdfSource } from "../documents-shared/use-pdf-source";
import { usePdfjsDocument } from "../shared/use-pdfjs-document";
import { findRedactions } from "./find-redactions";
import { createSearchPattern } from "./redaction-geometry";
import { RedactionPage } from "./redaction-page";

interface PdfRedactProps {
  readonly messages: ToolMessages<PdfRedactMessageKey>;
}

interface RedactionState {
  readonly patterns: readonly RegExp[];
  readonly redactions: readonly Redaction[];
  readonly searchCount: number;
  readonly source: PdfSource;
}

const presetPatterns = [
  { label: "Email Addresses", pattern: String.raw`[\w.+-]+@[\w-]+(?:\.[\w-]+)+` },
  { label: "Phone Numbers", pattern: String.raw`\+?\d[\d\s().-]{6,}\d` },
  { label: "Numbers", pattern: String.raw`\d[\d\s-]{2,}\d` },
] as const satisfies readonly { readonly label: PdfRedactMessageKey; readonly pattern: string }[];

const visibleReviewRows = 100;

function formatDpi(value: number) {
  return `${value} dpi`;
}

function getRedactionKey(redaction: Redaction) {
  return `${redaction.pageIndex}|${redaction.rects
    .map(function describeRect(rect) {
      return `${rect.left.toFixed(1)},${rect.top.toFixed(1)},${rect.width.toFixed(1)}`;
    })
    .join(";")}`;
}

export function PdfRedact({ messages }: PdfRedactProps): React.JSX.Element {
  const pdf = usePdfSource();
  const source = pdf.source;
  const document = usePdfjsDocument(source?.bytes).document;
  const sizes = usePdfPageSizes(document);
  const [query, setQuery] = useState("");
  const [isRegex, setIsRegex] = useState(false);
  const [matchCase, setMatchCase] = useState(false);
  const [state, setState] = useState<RedactionState>();
  const [searchStatus, setSearchStatus] = useState<{
    readonly source: PdfSource;
    readonly text: string;
  }>();
  const [isSearching, setIsSearching] = useState(false);
  const [pageIndex, setPageIndex] = useState(0);
  const [dpi, setDpi] = useState(200);
  const [removeProperties, setRemoveProperties] = useState(true);
  const [isProcessing, setIsProcessing] = useState(false);
  const [progress, setProgress] = useState("");
  const [error, setError] = useState("");
  const [result, setResult] = useState<{
    readonly output: PdfOutput;
    readonly remaining: number;
    readonly searched: boolean;
    readonly source: PdfSource;
  }>();
  const current = source && state?.source === source ? state : undefined;
  const redactions = current?.redactions ?? [];
  const output = result && result.source === source ? result : undefined;
  const status = source && searchStatus?.source === source ? searchStatus.text : "";
  const pageCount = source?.pageCount ?? 0;
  const safePageIndex = Math.min(pageIndex, Math.max(0, pageCount - 1));
  const pageSize = sizes?.[safePageIndex];
  const included = redactions.filter(function isIncluded(redaction) {
    return redaction.include;
  });

  function update(
    change: <PreviousType extends RedactionState>(
      previous: Readonly<PreviousType>,
    ) => RedactionState,
  ) {
    if (!source) return;
    setResult(undefined);
    setState(function applyChange<PreviousType extends RedactionState>(
      previous: Readonly<PreviousType> | undefined,
    ) {
      const base: RedactionState =
        previous?.source === source
          ? previous
          : { patterns: [], redactions: [], searchCount: 0, source };
      return change(base);
    });
  }

  async function search(pattern: Readonly<RegExp>) {
    if (!document || !source || isSearching) return;
    setIsSearching(true);
    try {
      const searchNumber = (current?.searchCount ?? 0) + 1;
      const found = await findRedactions(document, pattern, `search${searchNumber}`);
      setSearchStatus({
        source,
        text:
          found.length === 0
            ? messages["No matches found."]
            : formatMessage(messages["Found {count} matches."], { count: found.length }),
      });
      update(function addMatches<PreviousType extends RedactionState>(
        previous: Readonly<PreviousType>,
      ) {
        const known = new Set(previous.redactions.map(getRedactionKey));
        const added = found.filter(function isNew(redaction) {
          return !known.has(getRedactionKey(redaction));
        });
        return {
          ...previous,
          patterns: [...previous.patterns, pattern],
          redactions: [...previous.redactions, ...added],
          searchCount: searchNumber,
        };
      });
      const [first] = found;
      if (first) setPageIndex(first.pageIndex);
    } catch {
      setSearchStatus({ source, text: messages["Something went wrong. Try again."] });
    } finally {
      setIsSearching(false);
    }
  }

  function runSearch(text: string, regex: boolean, caseSensitive: boolean) {
    if (!source) return;
    const pattern = createSearchPattern({ caseSensitive, query: text, regex });
    if (!pattern) {
      if (text) {
        setSearchStatus({
          source,
          text: messages["That search is not a valid regular expression."],
        });
      }
      return;
    }
    void search(pattern);
  }

  function addDrawnBox(rect: ViewRect) {
    update(function addBox<PreviousType extends RedactionState>(previous: Readonly<PreviousType>) {
      return {
        ...previous,
        redactions: [
          ...previous.redactions,
          {
            id: `drawn-${crypto.randomUUID()}`,
            include: true,
            pageIndex: safePageIndex,
            rects: [rect],
            text: "",
          },
        ],
      };
    });
  }

  function setIncluded(id: string, include: boolean) {
    update(function toggle<PreviousType extends RedactionState>(previous: Readonly<PreviousType>) {
      return {
        ...previous,
        redactions: previous.redactions.map(function toggleOne(redaction) {
          return redaction.id === id ? { ...redaction, include } : redaction;
        }),
      };
    });
  }

  function removeRedaction(id: string) {
    update(function remove<PreviousType extends RedactionState>(previous: Readonly<PreviousType>) {
      return {
        ...previous,
        redactions: previous.redactions.filter(function keep(redaction) {
          return redaction.id !== id;
        }),
      };
    });
  }

  async function redact() {
    if (!source || !document || isProcessing || included.length === 0) return;
    setIsProcessing(true);
    setError("");
    setResult(undefined);
    try {
      const boxesByPage = new Map<number, ViewRect[]>();
      for (const redaction of included) {
        boxesByPage.set(redaction.pageIndex, [
          ...(boxesByPage.get(redaction.pageIndex) ?? []),
          ...redaction.rects,
        ]);
      }
      const { applyRedactions, countRemainingMatches } = await import("./apply-redactions");
      const bytes = await applyRedactions(
        source.bytes,
        document,
        boxesByPage,
        { dpi, stripMetadata: removeProperties },
        function reportProgress(done, total) {
          setProgress(`${done} / ${total}`);
        },
      );
      const patterns = current?.patterns ?? [];
      const remaining = await countRemainingMatches(bytes, patterns);
      setResult({
        output: createPdfOutput(bytes, source.file.name, "redacted"),
        remaining,
        searched: patterns.length > 0,
        source,
      });
    } catch {
      setError(messages["Something went wrong. Try again."]);
    } finally {
      setIsProcessing(false);
      setProgress("");
    }
  }

  const pageRedactions = redactions.filter(function isOnPage(redaction) {
    return redaction.pageIndex === safePageIndex;
  });

  return (
    <div className="flex flex-col gap-6 pb-24">
      <PdfSourceSection messages={messages} pdf={pdf} disabled={isProcessing} />
      {source ? (
        <>
          <form
            className="flex flex-col gap-3"
            onSubmit={function submitSearch(event: { readonly preventDefault: () => void }) {
              event.preventDefault();
              runSearch(query, isRegex, matchCase);
            }}
          >
            <IosListSection className="px-0" header={messages.Search} footer={status || undefined}>
              <ToolTextInputRow
                label={messages.Search}
                type="search"
                placeholder={messages["Text or pattern to black out"]}
                monospace={isRegex}
                value={query}
                onChange={setQuery}
              />
              <IosSwitchRow
                label={messages["Regular Expression"]}
                checked={isRegex}
                onCheckedChange={setIsRegex}
              />
              <IosSwitchRow
                label={messages["Match Case"]}
                checked={matchCase}
                onCheckedChange={setMatchCase}
              />
            </IosListSection>
            <div className="flex flex-wrap items-center gap-2 px-4">
              <button
                type="submit"
                disabled={!document || isSearching || !query}
                className={iosChipButtonClassName}
              >
                {isSearching ? messages["Processing…"] : messages.Find}
              </button>
              {presetPatterns.map(function renderPreset(preset) {
                return (
                  <button
                    key={preset.label}
                    type="button"
                    disabled={!document || isSearching}
                    className={iosChipButtonClassName}
                    onClick={function searchPreset() {
                      runSearch(preset.pattern, true, false);
                    }}
                  >
                    {messages[preset.label]}
                  </button>
                );
              })}
            </div>
          </form>
          {document && pageSize ? (
            <section className="flex flex-col gap-3" aria-label={messages.Redactions}>
              <Text className="px-5 text-ios-footnote text-ios-secondary-label">
                {
                  messages[
                    "Drag across the page to black out any area, such as a signature or photo."
                  ]
                }
              </Text>
              <PageStepper
                pageCount={pageCount}
                pageIndex={safePageIndex}
                previousLabel={messages["Previous Page"]}
                nextLabel={messages["Next Page"]}
                status={formatMessage(messages["Page {number} of {count}"], {
                  count: pageCount,
                  number: safePageIndex + 1,
                })}
                onChange={setPageIndex}
              />
              <div className="mx-auto w-full max-w-3xl">
                <RedactionPage
                  key={safePageIndex}
                  document={document}
                  pageNumber={safePageIndex + 1}
                  label={formatMessage(messages["Page {number}"], { number: safePageIndex + 1 })}
                  size={pageSize}
                  redactions={pageRedactions}
                  onDraw={addDrawnBox}
                />
              </div>
            </section>
          ) : null}
          <IosListSection
            className="px-0"
            header={messages.Redactions}
            footer={
              redactions.length === 0
                ? messages["Nothing to redact yet. Search for text or draw a box on a page."]
                : redactions.length > visibleReviewRows
                  ? formatMessage(messages["And {count} more"], {
                      count: redactions.length - visibleReviewRows,
                    })
                  : undefined
            }
          >
            {redactions.slice(0, visibleReviewRows).map(function renderRedaction(redaction) {
              return (
                <li key={redaction.id} className="flex min-h-11 items-center gap-3 px-4 py-2">
                  <input
                    type="checkbox"
                    checked={redaction.include}
                    aria-label={redaction.text || messages["Drawn area"]}
                    className="size-5 shrink-0 accent-ios-tint"
                    onChange={function toggleRedaction<
                      EventType extends React.ChangeEvent<HTMLInputElement>,
                    >(event: Readonly<EventType>) {
                      setIncluded(redaction.id, event.currentTarget.checked);
                    }}
                  />
                  <button
                    type="button"
                    className="flex min-w-0 flex-1 flex-col items-start text-left outline-none focus-visible:underline"
                    onClick={function showRedaction() {
                      setPageIndex(redaction.pageIndex);
                    }}
                  >
                    <Text
                      as="span"
                      numberOfLines={1}
                      className={cn(
                        "text-ios-body",
                        redaction.include ? "text-ios-label" : "text-ios-secondary-label",
                      )}
                    >
                      {redaction.text || messages["Drawn area"]}
                    </Text>
                    <Text as="span" className="text-ios-footnote text-ios-secondary-label">
                      {formatMessage(messages["Page {number}"], {
                        number: redaction.pageIndex + 1,
                      })}
                    </Text>
                  </button>
                  <button
                    type="button"
                    className={iosChipButtonClassName}
                    onClick={function removeOne() {
                      removeRedaction(redaction.id);
                    }}
                  >
                    {messages.Remove}
                  </button>
                </li>
              );
            })}
          </IosListSection>
          {redactions.length > 0 ? (
            <div className="flex px-4">
              <button
                type="button"
                className={iosChipButtonClassName}
                onClick={function removeAll() {
                  update(function clearRedactions<PreviousType extends RedactionState>(
                    previous: Readonly<PreviousType>,
                  ) {
                    return { ...previous, patterns: [], redactions: [] };
                  });
                }}
              >
                {messages["Remove All"]}
              </button>
            </div>
          ) : null}
          <IosListSection
            className="px-0"
            header={messages.Options}
            footer={
              messages[
                "Pages with redactions become images at this resolution, so the hidden text is removed for good. Other pages stay unchanged."
              ]
            }
          >
            <ToolSliderRow
              label={messages.Resolution}
              min={100}
              max={300}
              step={10}
              value={dpi}
              formatValue={formatDpi}
              onChange={setDpi}
            />
            <IosSwitchRow
              label={messages["Remove Document Properties"]}
              checked={removeProperties}
              onCheckedChange={setRemoveProperties}
            />
          </IosListSection>
          {error ? (
            <Text role="alert" className="px-5 text-ios-footnote text-ios-red">
              {error}
            </Text>
          ) : null}
          {output ? (
            <PdfResultSection
              heading={messages.Result}
              downloadLabel={messages.Download}
              name={output.output.name}
              size={output.output.blob.size}
              footer={
                output.searched
                  ? output.remaining === 0
                    ? messages["Verified: none of the searched text remains in the redacted PDF."]
                    : formatMessage(
                        messages[
                          "Warning: {count} matches of your searches are still in the PDF, on pages or areas left unredacted."
                        ],
                        { count: output.remaining },
                      )
                  : undefined
              }
              onDownload={function download() {
                downloadPdfOutput(output.output);
              }}
            />
          ) : null}
          <IosFloatingActionBar>
            <button
              type="button"
              disabled={isProcessing || !document || included.length === 0}
              className={cn(iosFilledButtonClassName, "pointer-events-auto w-full max-w-sm")}
              onClick={function startRedacting() {
                void redact();
              }}
            >
              {isProcessing ? `${messages["Processing…"]} ${progress}` : messages["Redact PDF"]}
            </button>
          </IosFloatingActionBar>
        </>
      ) : null}
    </div>
  );
}
