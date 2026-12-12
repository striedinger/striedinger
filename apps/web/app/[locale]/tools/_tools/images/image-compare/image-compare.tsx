"use client";
import type * as React from "react";

import { PhotoIcon } from "@workspace/icons/photo-icon";
import { Text } from "@workspace/ui/components/text";
import { useEffect, useState } from "react";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { PanZoomState } from "../batch-shared/pan-zoom-math";
import type { CompareRequest, CompareResponse } from "./compare-engine";
import type { ImageCompareMessageKey } from "./image-compare-messages";

import { IosFileDropZone } from "../../../../../../components/ios/ios-file-drop-zone";
import { IosListSection } from "../../../../../../components/ios/ios-list-section";
import { IosSegmentedControl } from "../../../../../../components/ios/ios-segmented-control";
import { IosValueRow } from "../../../../../../components/ios/ios-value-row";
import { ToolFilePicker } from "../../../../../../components/tools/tool-file-picker";
import { ToolSliderRow } from "../../../../../../components/tools/tool-slider-row";
import { consumeResult } from "../../../../../../lib/consume-result";
import { getNumberFormat } from "../../../../../../lib/intl-cache";
import { useDebouncedValue } from "../../../../../../lib/tools/use-debounced-value";
import { CollectionNoticeText } from "../batch-shared/collection-notice-text";
import { createDrawingCanvas, getDrawingContext } from "../batch-shared/drawing-canvas";
import { useImageCollection, type CollectedImage } from "../batch-shared/use-image-collection";
import { useWorkerRunner } from "../batch-shared/use-worker-runner";
import { createWorkerRunner } from "../batch-shared/worker-runner";
import { compareModes, type CompareMode, type PreparedPair } from "./compare-mode";
import { getComparisonSize } from "./compare-pixels";
import { CompareSlot } from "./compare-slot";
import { CompareStage } from "./compare-stage";

const maxComparisonSide = 2048;

const modeLabelKeys = {
  slider: "Slider",
  "side-by-side": "Side by Side",
  overlay: "Overlay",
  difference: "Difference",
  blink: "Blink",
} as const satisfies Record<CompareMode, ImageCompareMessageKey>;

function createCompareRunner() {
  return createWorkerRunner<CompareRequest, CompareResponse>(
    function startCompareWorker() {
      return new Worker(new URL("./compare-worker.ts", import.meta.url), { type: "module" });
    },
    async function compareOnMainThread(request) {
      const { runComparison } = await import("./compare-engine");
      return runComparison(request);
    },
  );
}

function readPixels(bitmap: ImageBitmap, width: number, height: number) {
  const canvas = createDrawingCanvas(width, height);
  const context = getDrawingContext(canvas);
  context.drawImage(bitmap, 0, 0, width, height);
  return context.getImageData(0, 0, width, height);
}

function preparePair(first: CollectedImage, second: CollectedImage): PreparedPair | null {
  if (!first.bitmap || !second.bitmap) return null;
  const { height, width } = getComparisonSize(first.width, first.height, maxComparisonSide);
  return {
    first: readPixels(first.bitmap, width, height),
    height,
    second: readPixels(second.bitmap, width, height),
    width,
  };
}

function formatAmplification(value: number) {
  return `${value}×`;
}

function formatPercent(value: number) {
  return `${value}%`;
}

function formatMilliseconds(value: number) {
  return `${value} ms`;
}

interface ImageCompareProps {
  readonly locale: string;
  readonly messages: ToolMessages<ImageCompareMessageKey>;
}

export function ImageCompare({ locale, messages }: ImageCompareProps): React.JSX.Element {
  const firstCollection = useImageCollection({ bitmapMaxSide: maxComparisonSide, maxFiles: 1 });
  const secondCollection = useImageCollection({ bitmapMaxSide: maxComparisonSide, maxFiles: 1 });
  const [first] = firstCollection.images;
  const [second] = secondCollection.images;
  const [mode, setMode] = useState<CompareMode>("slider");
  const [view, setView] = useState<PanZoomState>({ scale: 1, x: 0, y: 0 });
  const [position, setPosition] = useState(50);
  const [opacity, setOpacity] = useState(50);
  const [amplification, setAmplification] = useState(4);
  const [tolerance, setTolerance] = useState(8);
  const [blinkInterval, setBlinkInterval] = useState(600);
  const [similarity, setSimilarity] = useState<{
    readonly pair: PreparedPair;
    readonly value: number;
  } | null>(null);
  const [difference, setDifference] = useState<{
    readonly diff: ImageData;
    readonly differingPixels: number;
    readonly pair: PreparedPair;
    readonly totalPixels: number;
  } | null>(null);
  const [failed, setFailed] = useState(false);
  const runCompare = useWorkerRunner(createCompareRunner);
  const [pair, setPair] = useState<PreparedPair | null>(null);
  const differenceSettings = useDebouncedValue(`${amplification}:${tolerance}`, 150);
  const currentSimilarity = similarity?.pair === pair ? similarity.value : null;
  const currentDifference = difference?.pair === pair ? difference : null;
  const percentFormat = getNumberFormat(locale, {
    maximumFractionDigits: 2,
    minimumFractionDigits: 2,
    style: "percent",
  });

  useEffect(
    function measureDifferences(): (() => void) | undefined {
      if (!pair) return undefined;
      let isCurrent = true;
      const [amplificationSetting = 4, toleranceSetting = 8] = differenceSettings
        .split(":")
        .map(Number);
      void consumeResult(
        runCompare({
          first: pair.first.data,
          height: pair.height,
          kind: "load",
          second: pair.second.data,
          width: pair.width,
        }).then(function storeSimilarity(response) {
          if (isCurrent && response.kind === "load") {
            setSimilarity({ pair, value: response.similarity });
          }
          return runCompare({
            amplification: amplificationSetting,
            kind: "diff",
            tolerance: toleranceSetting,
          });
        }),
        function storeDifference(response) {
          if (!isCurrent || response.kind !== "diff") return;
          setDifference({
            diff: new ImageData(response.diff, pair.width, pair.height),
            differingPixels: response.differingPixels,
            pair,
            totalPixels: response.totalPixels,
          });
          setFailed(false);
        },
      ).catch(function reportFailure() {
        if (isCurrent) setFailed(true);
      });
      return function ignoreStaleResults() {
        isCurrent = false;
      };
    },
    [differenceSettings, pair, runCompare],
  );

  async function loadImages(firstFiles: readonly File[], secondFiles: readonly File[]) {
    const [nextFirst, nextSecond] = await Promise.all([
      firstFiles.length > 0 ? firstCollection.add(firstFiles, true) : [first],
      secondFiles.length > 0 ? secondCollection.add(secondFiles, true) : [second],
    ]);
    const [firstImage] = nextFirst;
    const [secondImage] = nextSecond;
    setPair(firstImage && secondImage ? preparePair(firstImage, secondImage) : null);
  }

  function addFiles(files: readonly File[]) {
    const [firstFile, secondFile] = files;
    if (!firstFile) return;
    if (secondFile) void loadImages([firstFile], [secondFile]);
    else if (first && !second) void loadImages([], [firstFile]);
    else void loadImages([firstFile], []);
  }

  const noticeLabels = {
    rejected: messages["Files that could not be read: {count}"],
    skipped: messages["Files over the limit of {max} that were skipped: {count}"],
  };
  const notices = (
    <>
      <CollectionNoticeText labels={noticeLabels} maxFiles={1} notice={firstCollection.notice} />
      <CollectionNoticeText labels={noticeLabels} maxFiles={1} notice={secondCollection.notice} />
    </>
  );

  if (!first && !second && !firstCollection.isLoading && !secondCollection.isLoading) {
    return (
      <>
        <ToolFilePicker
          accept="image/*"
          multiple
          icon={<PhotoIcon />}
          labels={{
            choose: messages["Choose Two Images"],
            description:
              messages[
                "See what changed between two versions with a slider, overlay, or pixel difference."
              ],
            drop: messages["Drop files to add them"],
            note: messages["Your files stay on this device."],
            title: messages["Add two images to compare"],
          }}
          onFiles={addFiles}
        />
        {notices}
      </>
    );
  }

  const sizesDiffer = Boolean(
    first && second && (first.width !== second.width || first.height !== second.height),
  );

  return (
    <div className="flex flex-col gap-6">
      <div className="grid gap-3 lg:grid-cols-2">
        <CompareSlot
          label={messages["Image A"]}
          image={first}
          emptyLabel={messages["No image yet"]}
          chooseLabel={first ? messages.Replace : messages.Choose}
          onFiles={function replaceFirst(files) {
            void loadImages(files.slice(0, 1), []);
          }}
        />
        <CompareSlot
          label={messages["Image B"]}
          image={second}
          emptyLabel={messages["No image yet"]}
          chooseLabel={second ? messages.Replace : messages.Choose}
          onFiles={function replaceSecond(files) {
            void loadImages([], files.slice(0, 1));
          }}
        />
      </div>
      {notices}
      <IosFileDropZone label={messages["Drop files to add them"]} onFiles={addFiles} />
      {pair ? (
        <>
          <IosSegmentedControl
            label={messages.Mode}
            value={mode}
            options={compareModes.map(function createOption(value) {
              return { value, label: messages[modeLabelKeys[value]] };
            })}
            onChange={setMode}
          />
          <CompareStage
            mode={mode}
            pair={pair}
            diff={currentDifference?.diff ?? null}
            view={view}
            onViewChange={setView}
            position={position}
            onDividerChange={setPosition}
            opacity={opacity}
            blinkInterval={blinkInterval}
            labels={{
              actualSize: messages["Actual size"],
              divider: messages.Divider,
              fill: messages.Fill,
              first: messages["Image A"],
              fit: messages.Fit,
              second: messages["Image B"],
              viewport: messages["Comparison view"],
              zoomIn: messages["Zoom in"],
              zoomOut: messages["Zoom out"],
            }}
          />
          {mode === "overlay" || mode === "difference" || mode === "blink" ? (
            <IosListSection className="px-0" label={messages.Options}>
              {mode === "overlay" ? (
                <ToolSliderRow
                  label={messages["Image B opacity"]}
                  min={0}
                  max={100}
                  value={opacity}
                  formatValue={formatPercent}
                  onChange={setOpacity}
                />
              ) : null}
              {mode === "difference" ? (
                <ToolSliderRow
                  label={messages.Amplification}
                  min={1}
                  max={20}
                  value={amplification}
                  formatValue={formatAmplification}
                  onChange={setAmplification}
                />
              ) : null}
              {mode === "blink" ? (
                <ToolSliderRow
                  label={messages.Interval}
                  min={150}
                  max={2000}
                  step={50}
                  value={blinkInterval}
                  formatValue={formatMilliseconds}
                  onChange={setBlinkInterval}
                />
              ) : null}
            </IosListSection>
          ) : null}
          <IosListSection
            className="px-0"
            header={messages.Results}
            footer={
              sizesDiffer
                ? messages[
                    "The images have different sizes, so Image B is scaled to Image A's size for the comparison."
                  ]
                : messages[
                    "Similarity uses the structural similarity index (SSIM), where 100% means identical."
                  ]
            }
          >
            <IosValueRow
              label={messages["Image A"]}
              value={first ? `${first.width} × ${first.height}` : "—"}
            />
            <IosValueRow
              label={messages["Image B"]}
              value={second ? `${second.width} × ${second.height}` : "—"}
            />
            <IosValueRow
              label={messages.Similarity}
              value={currentSimilarity === null ? "…" : percentFormat.format(currentSimilarity)}
            />
            <IosValueRow
              label={messages["Differing pixels"]}
              value={
                currentDifference
                  ? percentFormat.format(
                      currentDifference.differingPixels / currentDifference.totalPixels,
                    )
                  : "…"
              }
            />
            <ToolSliderRow
              label={messages.Tolerance}
              min={0}
              max={128}
              value={tolerance}
              onChange={setTolerance}
            />
          </IosListSection>
          {failed ? (
            <Text role="alert" className="px-5 text-ios-footnote text-ios-red">
              {messages["Something went wrong. Try again."]}
            </Text>
          ) : null}
        </>
      ) : (
        <Text className="px-5 text-ios-footnote text-ios-secondary-label">
          {firstCollection.isLoading || secondCollection.isLoading
            ? messages["Processing…"]
            : messages["Add a second image to start comparing."]}
        </Text>
      )}
    </div>
  );
}
