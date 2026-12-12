"use client";
import type { Change } from "diff";
import type { PDFDocumentProxy } from "pdfjs-dist";
import type * as React from "react";

import { Text } from "@workspace/ui/components/text";
import { cn } from "@workspace/ui/lib/utils";
import { useEffect, useState } from "react";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { CompareView } from "./compare-viewer";
import type { PdfCompareMessageKey } from "./pdf-compare-messages";
import type * as RenderComparisonModule from "./render-comparison";
import type { RenderedPair } from "./render-comparison";

import { IosListSection } from "../../../../../../components/ios/ios-list-section";
import { IosSegmentedControl } from "../../../../../../components/ios/ios-segmented-control";
import { formatMessage } from "../../../../../../components/tools/tool-messages";
import { ToolNumberRow } from "../../../../../../components/tools/tool-number-row";
import { ToolSliderRow } from "../../../../../../components/tools/tool-slider-row";
import { processBatch } from "../../../../../../lib/batch";
import { consumeResult } from "../../../../../../lib/consume-result";
import { getNumberFormat } from "../../../../../../lib/intl-cache";
import { PdfSourceSection } from "../documents-shared/pdf-source-section";
import { usePdfSource } from "../documents-shared/use-pdf-source";
import { usePdfjsDocument } from "../shared/use-pdfjs-document";
import { CompareViewer } from "./compare-viewer";
import { alignPages, diffPixels, highlightDifferences, overlayPixels } from "./pixel-diff";
import { TextDiffView } from "./text-diff-view";

interface PdfCompareProps {
  readonly locale: string;
  readonly messages: ToolMessages<PdfCompareMessageKey>;
}

interface PairView {
  readonly difference: ImageData;
  readonly key: string;
  readonly overlay: ImageData;
  readonly pair: RenderedPair;
}

const viewWidth = 1000;
const maximumScoredPairs = 300;

function toImageData(pixels: Readonly<Uint8ClampedArray>, width: number, height: number) {
  return new ImageData(new Uint8ClampedArray(pixels), width, height);
}

export function PdfCompare({ locale, messages }: PdfCompareProps): React.JSX.Element {
  const firstPdf = usePdfSource();
  const secondPdf = usePdfSource();
  const firstDocument = usePdfjsDocument(firstPdf.source?.bytes).document;
  const secondDocument = usePdfjsDocument(secondPdf.source?.bytes).document;
  const [offset, setOffset] = useState(0);
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [view, setView] = useState<CompareView>("side-by-side");
  const [zoom, setZoom] = useState(100);
  const [scores, setScores] = useState<{
    readonly key: string;
    readonly values: readonly (number | undefined)[];
  }>();
  const [pairView, setPairView] = useState<PairView>();
  const [textDiff, setTextDiff] = useState<{
    readonly changes: readonly Change[];
    readonly key: string;
  }>();
  const safeOffset = Number.isFinite(offset) ? Math.round(offset) : 0;
  const pairs =
    firstDocument && secondDocument
      ? alignPages(firstDocument.numPages, secondDocument.numPages, safeOffset)
      : [];
  const selected = pairs[Math.min(selectedIndex, Math.max(0, pairs.length - 1))];
  const scoresKey = firstDocument && secondDocument ? `${pairs.length}|${safeOffset}` : "";
  const currentScores = scores?.key === scoresKey ? scores.values : [];
  const pairKey = selected ? `${scoresKey}|${selected.first}|${selected.second}` : "";
  const currentPair = pairView?.key === pairKey ? pairView : undefined;
  const currentText = textDiff?.key === pairKey ? textDiff.changes : undefined;
  const percentFormat = getNumberFormat(locale, { maximumFractionDigits: 1, style: "percent" });

  useEffect(
    function scorePages(): (() => void) | undefined {
      if (!firstDocument || !secondDocument) return undefined;
      let cancelled = false;
      function isCancelled() {
        return cancelled;
      }
      const pageOffset = safeOffset;
      const alignedPairs = alignPages(
        firstDocument.numPages,
        secondDocument.numPages,
        pageOffset,
      ).slice(0, maximumScoredPairs);
      const key = `${alignPages(firstDocument.numPages, secondDocument.numPages, pageOffset).length}|${pageOffset}`;
      async function scoreAll<
        FirstType extends PDFDocumentProxy,
        SecondType extends PDFDocumentProxy,
      >(first: Readonly<FirstType>, second: Readonly<SecondType>) {
        const values: (number | undefined)[] = [];
        const { scorePair } = await import("./render-comparison");
        for await (const pair of processBatch(alignedPairs)) {
          if (isCancelled()) return;

          values.push(await scorePair(first, pair.first, second, pair.second));
          if (!isCancelled()) setScores({ key, values: [...values] });
        }
      }
      scoreAll(firstDocument, secondDocument).catch(function ignoreFailure() {});
      return function cancel() {
        cancelled = true;
      };
    },
    [firstDocument, secondDocument, safeOffset],
  );

  useEffect(
    function renderSelectedPair(): (() => void) | undefined {
      if (!firstDocument || !secondDocument || !selected) return undefined;
      let cancelled = false;
      function isCancelled() {
        return cancelled;
      }
      const key = pairKey;
      consumeResult(import("./render-comparison"), async function render<
        ModuleType extends typeof RenderComparisonModule,
      >(module: Readonly<ModuleType>) {
        const pair = await module.renderPair(
          firstDocument,
          selected.first,
          secondDocument,
          selected.second,
          viewWidth,
        );
        if (isCancelled()) return;
        const { mask } = diffPixels(pair.first.data, pair.second.data);
        setPairView({
          difference: toImageData(
            highlightDifferences(pair.first.data, mask),
            pair.width,
            pair.height,
          ),
          key,
          overlay: toImageData(
            overlayPixels(pair.first.data, pair.second.data),
            pair.width,
            pair.height,
          ),
          pair,
        });
        const [firstText, secondText, { diffWords }] = await Promise.all([
          module.readPageText(firstDocument, selected.first),
          module.readPageText(secondDocument, selected.second),
          import("diff"),
        ]);
        if (isCancelled()) return;
        const changes = diffWords(firstText.slice(0, 50_000), secondText.slice(0, 50_000));
        const hasChanges = changes.some(function isChange(change: {
          readonly added: boolean;
          readonly removed: boolean;
        }) {
          return change.added || change.removed;
        });
        setTextDiff({ changes: hasChanges ? changes : [], key });
      }).catch(function ignoreFailure() {});
      return function cancel() {
        cancelled = true;
      };
    },
    [firstDocument, secondDocument, selected, pairKey],
  );

  function describePair(pair: { readonly first: number | null; readonly second: number | null }) {
    if (pair.first === null) {
      return `${formatMessage(messages["Page {number}"], { number: (pair.second ?? 0) + 1 })} · ${messages["Only in the revised version"]}`;
    }
    if (pair.second === null) {
      return `${formatMessage(messages["Page {number}"], { number: pair.first + 1 })} · ${messages["Only in the original"]}`;
    }
    return formatMessage(messages["Pages {first} and {second}"], {
      first: pair.first + 1,
      second: pair.second + 1,
    });
  }

  function describeScore(score: number | undefined) {
    if (score === undefined) return "…";
    if (score === 0) return messages["No visible changes"];
    return formatMessage(messages["{percent} changed"], {
      percent: percentFormat.format(Math.max(score, 0.001)),
    });
  }

  const bothReady = Boolean(firstDocument && secondDocument);
  const isScoring = bothReady && currentScores.length < Math.min(pairs.length, maximumScoredPairs);

  return (
    <div className="flex flex-col gap-6 pb-12">
      <div className="grid gap-4 lg:grid-cols-2">
        <PdfSourceSection
          messages={messages}
          pdf={firstPdf}
          heading={messages.Original}
          screenDrop={false}
        />
        <PdfSourceSection
          messages={messages}
          pdf={secondPdf}
          heading={messages.Revised}
          screenDrop={false}
        />
      </div>
      {bothReady ? (
        <>
          <IosListSection
            className="px-0"
            header={messages.Options}
            footer={
              messages[
                "Use an offset when one document has extra pages at the start. With 1, page 1 of the original is compared with page 2 of the revised version."
              ]
            }
          >
            <ToolNumberRow
              label={messages["Page Offset"]}
              step={1}
              min={-50}
              max={50}
              value={offset}
              onChange={function changeOffset(value) {
                setOffset(value);
                setSelectedIndex(0);
              }}
            />
          </IosListSection>
          <div className="grid gap-6 lg:grid-cols-[16rem_minmax(0,1fr)]">
            <section aria-label={messages["Changes by Page"]} className="flex flex-col gap-1.5">
              <Text
                as="h2"
                className="px-5 text-ios-subheadline font-semibold text-ios-secondary-label"
              >
                {messages["Changes by Page"]}
              </Text>
              <ul className="m-0 flex max-h-128 list-none flex-col overflow-y-auto rounded-ios-xl bg-ios-grouped-cell p-0">
                {pairs.slice(0, maximumScoredPairs).map(function renderPair(pair, index) {
                  const score = currentScores[index];
                  const isSelected = selected === pair;
                  return (
                    <li key={`${pair.first}-${pair.second}`}>
                      <button
                        type="button"
                        aria-pressed={isSelected}
                        aria-label={`${describePair(pair)}, ${describeScore(score)}`}
                        className={cn(
                          "flex w-full items-center gap-3 px-4 py-2.5 text-left outline-none focus-visible:bg-ios-fill",
                          isSelected ? "bg-ios-tint/12" : "active:bg-ios-grouped-cell-pressed",
                        )}
                        onClick={function selectPair() {
                          setSelectedIndex(index);
                        }}
                      >
                        <span
                          aria-hidden="true"
                          className={cn(
                            "size-2.5 shrink-0 rounded-full",
                            score === undefined
                              ? "bg-ios-fill"
                              : score === 0
                                ? "bg-ios-green"
                                : score < 0.02
                                  ? "bg-ios-orange"
                                  : "bg-ios-red",
                          )}
                        />
                        <span className="flex min-w-0 flex-col">
                          <Text as="span" className="text-ios-subheadline text-ios-label">
                            {describePair(pair)}
                          </Text>
                          <Text
                            as="span"
                            className="text-ios-footnote text-ios-secondary-label tabular-nums"
                          >
                            {describeScore(score)}
                          </Text>
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
              {isScoring ? (
                <Text
                  aria-live="polite"
                  className="px-5 text-ios-footnote text-ios-secondary-label"
                >
                  {messages["Comparing pages…"]}
                </Text>
              ) : null}
            </section>
            <div className="flex min-w-0 flex-col gap-4">
              <IosSegmentedControl
                label={messages.View}
                value={view}
                options={[
                  { value: "side-by-side", label: messages["Side by Side"] },
                  { value: "overlay", label: messages.Overlay },
                  { value: "blink", label: messages.Blink },
                  { value: "difference", label: messages.Difference },
                ]}
                onChange={setView}
              />
              <IosListSection className="px-0">
                <ToolSliderRow
                  label={messages.Zoom}
                  min={50}
                  max={300}
                  step={10}
                  value={zoom}
                  formatValue={formatPercent}
                  onChange={setZoom}
                />
              </IosListSection>
              {currentPair ? (
                <CompareViewer
                  pair={currentPair.pair}
                  overlay={currentPair.overlay}
                  difference={currentPair.difference}
                  view={view}
                  zoom={zoom}
                  labels={{
                    blinkSwitch: messages.Switch,
                    firstName: messages.Original,
                    overlayHint:
                      view === "overlay"
                        ? messages[
                            "Red marks content only in the original, blue marks content only in the revised version."
                          ]
                        : messages["Changed pixels are marked in red over the original."],
                    secondName: messages.Revised,
                  }}
                />
              ) : (
                <div className="h-96 animate-pulse rounded-ios-xl bg-ios-tertiary-fill motion-reduce:animate-none" />
              )}
              {currentText ? (
                <TextDiffView
                  heading={messages["Text Changes"]}
                  emptyLabel={messages["No text changes on this page."]}
                  changes={currentText}
                />
              ) : null}
            </div>
          </div>
        </>
      ) : null}
    </div>
  );
}

function formatPercent(value: number) {
  return `${value}%`;
}
