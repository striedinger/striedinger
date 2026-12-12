"use client";
import type * as React from "react";

import { PhotoIcon } from "@workspace/icons/photo-icon";
import { PlusIcon } from "@workspace/icons/plus-icon";
import { Text } from "@workspace/ui/components/text";
import { cn } from "@workspace/ui/lib/utils";
import { lazy, Suspense, useEffect, useRef, useState } from "react";

import type { OnDeviceAiLabels } from "../../../components/ios/ios-intelligence-card";
import type * as OptimizeGifModule from "./optimize-gif";
import type * as OptimizeSvgModule from "./optimize-svg";
import type { CompressionMode, ImageOptimizerLabels, OptimizerItem, OutputFormat } from "./types";

import { iosFilledButtonClassName } from "../../../components/ios/ios-button-styles";
import { IosFileDropZone } from "../../../components/ios/ios-file-drop-zone";
import { IosFileEmptyState } from "../../../components/ios/ios-file-empty-state";
import { IosFloatingActionBar } from "../../../components/ios/ios-floating-action-bar";
import { consumeResult } from "../../../lib/consume-result";
import { downloadBlob } from "../../../lib/download-blob";
import { defineOnDeviceAiProbe, useOnDeviceAi } from "../../../lib/on-device-ai/use-on-device-ai";
import { hasText } from "../../../lib/values";
import { getImageDescriptionOptions } from "./image-description-options";
import { targetRatioForMode } from "./optimization-settings";
import { cancelImageOptimizations, optimizeImage } from "./optimize-image";
import { OptimizerFileList } from "./optimizer-file-list";
import { OptimizerSettings } from "./optimizer-settings";

const MAX_FILES = 20;

function download(item: OptimizerItem) {
  if (item.output) downloadBlob(item.output, item.outputName ?? item.file.name);
}

function loadImageDescriptionCard() {
  return import("./image-description-card");
}

const ImageDescriptionCard = lazy(async function importImageDescriptionCard() {
  const loaded = await loadImageDescriptionCard();
  return { default: loaded.ImageDescriptionCard };
});

function preloadImageDescriptionCard() {
  void loadImageDescriptionCard();
}

interface ImageOptimizerProps {
  readonly aiLabels: OnDeviceAiLabels;
  readonly labels: ImageOptimizerLabels;
  readonly locale: string;
}

export function ImageOptimizer({
  aiLabels,
  labels,
  locale,
}: ImageOptimizerProps): React.JSX.Element {
  const [items, setItems] = useState<OptimizerItem[]>([]);
  const [compressionMode, setCompressionMode] = useState<CompressionMode>("balanced");
  const [quality, setQuality] = useState(68);
  const encodedQualityRef = useRef(68);
  const [maxDimension, setMaxDimension] = useState(2560);
  const [outputFormat, setOutputFormat] = useState<OutputFormat>("auto");
  const [notice, setNotice] = useState<string>();
  const [describedItemId, setDescribedItemId] = useState<string | null>(null);
  const canDescribe = useOnDeviceAi(
    defineOnDeviceAiProbe("LanguageModel", `image-description:${locale}`, function checkImages() {
      return LanguageModel.availability(getImageDescriptionOptions(locale));
    }),
  );
  const describedItem = items.find(function isDescribed(item) {
    return item.id === describedItemId;
  });
  const activeJobRef = useRef<{ readonly itemId: string } | null>(null);
  const autoSavingsTarget = Math.round((1 - targetRatioForMode(quality, compressionMode)) * 100);

  useEffect(
    function processQueue() {
      const next = items.find(function findQueued(item) {
        return item.status === "queued";
      });
      if (!next || activeJobRef.current) return;

      const job = { itemId: next.id };
      activeJobRef.current = job;
      const activeId = next.id;
      setItems(function markOptimizing<Item extends OptimizerItem>(
        current: readonly Readonly<Item>[],
      ) {
        return current.map(function updateItem(item) {
          return item.id === activeId
            ? { ...item, progress: 2, stage: "preparing", status: "optimizing" }
            : item;
        });
      });

      function updateProgress(progress: number, stage: OptimizerItem["stage"]) {
        if (!stage || activeJobRef.current !== job) return;
        setItems(function storeProgress<Item extends OptimizerItem>(
          current: readonly Readonly<Item>[],
        ) {
          return current.map(function updateItem(item) {
            return item.id === activeId && item.status === "optimizing"
              ? { ...item, progress, stage }
              : item;
          });
        });
      }

      const operation =
        next.file.type === "image/svg+xml"
          ? import("./optimize-svg").then(function loadSvgOptimizer<
              ModuleType extends typeof OptimizeSvgModule,
            >(module: Readonly<ModuleType>) {
              return module.optimizeSvg(next.file, compressionMode, updateProgress);
            })
          : next.file.type === "image/gif"
            ? import("./optimize-gif").then(function loadGifOptimizer<
                ModuleType extends typeof OptimizeGifModule,
              >(module: Readonly<ModuleType>) {
                return module.optimizeGif(
                  next.file,
                  { compressionMode, maxDimension, quality: quality / 100 },
                  updateProgress,
                );
              })
            : optimizeImage(
                next.file,
                { compressionMode, maxDimension, outputFormat, quality: quality / 100 },
                updateProgress,
              );

      void consumeResult(operation, function complete(output) {
        if (activeJobRef.current !== job) return;
        setItems(function storeOutput<Item extends OptimizerItem>(
          current: readonly Readonly<Item>[],
        ) {
          return current.map(function updateItem(item) {
            return item.id === next.id && item.status === "optimizing"
              ? {
                  ...item,
                  output,
                  outputName: createOutputName(item.file.name, output.type),
                  status: "done",
                }
              : item;
          });
        });
      })
        .catch(function fail(error: unknown) {
          if (activeJobRef.current !== job) return;
          setItems(function storeError<Item extends OptimizerItem>(
            current: readonly Readonly<Item>[],
          ) {
            return current.map(function updateItem(item) {
              return item.id === next.id && item.status === "optimizing"
                ? {
                    ...item,
                    error: error instanceof Error ? error.message : labels.unsupported,
                    status: "error",
                  }
                : item;
            });
          });
        })
        .finally(function continueQueue() {
          if (activeJobRef.current === job) activeJobRef.current = null;
        });
    },
    [compressionMode, items, labels.unsupported, maxDimension, outputFormat, quality],
  );

  function addFiles(files: readonly File[]) {
    const accepted = files.filter(function acceptFile(file) {
      return file.type.startsWith("image/") || /\.(?:heic|heif)$/iu.test(file.name);
    });
    if (accepted.length !== files.length) setNotice(labels.unsupported);
    if (items.length + accepted.length > MAX_FILES) setNotice(labels.tooManyFiles);
    const available = Math.max(0, MAX_FILES - items.length);
    setItems(function appendItems<Item extends OptimizerItem>(current: readonly Readonly<Item>[]) {
      return [
        ...current,
        ...accepted.slice(0, available).map(function createItem(file) {
          return { file, id: crypto.randomUUID(), status: "queued" as const };
        }),
      ];
    });
  }

  function requeueForSettledQuality() {
    if (encodedQualityRef.current === quality) return;
    encodedQualityRef.current = quality;
    requeueItems();
  }

  function cancelActiveJob(itemId?: string) {
    const job = activeJobRef.current;
    if (!job || (itemId !== undefined && job.itemId !== itemId)) return;
    activeJobRef.current = null;
    cancelImageOptimizations();
  }

  function requeueItems() {
    cancelActiveJob();
    setItems(function resetItems<Item extends OptimizerItem>(current: readonly Readonly<Item>[]) {
      return current.map(function resetItem(item) {
        return { file: item.file, id: item.id, status: "queued" };
      });
    });
  }

  function changeCompressionMode(nextMode: CompressionMode) {
    setCompressionMode(nextMode);
    if (nextMode === "lossless") {
      setMaxDimension(0);
      setOutputFormat("auto");
    }
    requeueItems();
  }

  function renameOutput(id: string, fileStem: string) {
    setItems(function renameItem<Item extends OptimizerItem>(current: readonly Readonly<Item>[]) {
      return current.map(function applyName(item) {
        if (item.id !== id) return item;
        const extension = /\.[^.]+$/u.exec(item.outputName ?? item.file.name)?.[0] ?? "";
        return { ...item, outputName: `${fileStem}${extension}` };
      });
    });
  }

  return (
    <div className="flex flex-col gap-2 pb-16">
      {items.length === 0 ? (
        <IosFileEmptyState
          icon={<PhotoIcon />}
          title={labels.dropPrompt}
          description={labels.supported}
          note={labels.privacy}
        />
      ) : (
        <OptimizerFileList
          items={items}
          labels={labels}
          maxFiles={MAX_FILES}
          onClear={function clear() {
            cancelActiveJob();
            setItems([]);
          }}
          onDescribe={canDescribe ? setDescribedItemId : undefined}
          onPrepareDescribe={preloadImageDescriptionCard}
          onDownload={download}
          onRemove={function remove(id) {
            cancelActiveJob(id);
            setItems(function removeItem<Item extends OptimizerItem>(
              current: readonly Readonly<Item>[],
            ) {
              return current.filter(function keep(entry) {
                return entry.id !== id;
              });
            });
          }}
        />
      )}
      {describedItem ? (
        <Suspense fallback={null}>
          <ImageDescriptionCard
            key={describedItem.id}
            aiLabels={aiLabels}
            item={describedItem}
            labels={labels}
            locale={locale}
            onClose={function closeDescription() {
              setDescribedItemId(null);
            }}
            onRename={renameOutput}
          />
        </Suspense>
      ) : null}
      {hasText(notice) ? (
        <Text role="alert" className="px-5 text-ios-footnote text-ios-red">
          {notice}
        </Text>
      ) : null}
      <OptimizerSettings
        autoSavingsTarget={autoSavingsTarget}
        compressionMode={compressionMode}
        labels={labels}
        maxDimension={maxDimension}
        onCompressionModeChange={changeCompressionMode}
        onMaxDimensionChange={function changeDimension(nextMaxDimension) {
          setMaxDimension(nextMaxDimension);
          requeueItems();
        }}
        onOutputFormatChange={function changeFormat(nextOutputFormat) {
          setOutputFormat(nextOutputFormat);
          requeueItems();
        }}
        onQualityChange={setQuality}
        onQualitySettle={requeueForSettledQuality}
        outputFormat={outputFormat}
        quality={quality}
      />
      <IosFileDropZone label={labels.dropActive} onFiles={addFiles} />
      <IosFloatingActionBar>
        <label
          htmlFor="image-file-input"
          className={cn(
            iosFilledButtonClassName,
            "pointer-events-auto w-full max-w-sm cursor-pointer",
          )}
        >
          <PlusIcon strokeWidth={2.8} />
          {items.length === 0 ? labels.chooseFiles : labels.addMore}
          <input
            id="image-file-input"
            className="sr-only"
            type="file"
            accept="image/*,.heic,.heif"
            multiple
            aria-describedby="image-file-limits"
            onChange={function selectFiles<EventType extends React.ChangeEvent<HTMLInputElement>>(
              event: Readonly<EventType>,
            ) {
              addFiles(Array.from(event.target.files ?? []));
              event.target.value = "";
            }}
          />
        </label>
        <span id="image-file-limits" className="sr-only">
          {labels.supported}
        </span>
      </IosFloatingActionBar>
    </div>
  );
}

function createOutputName(name: string, type: string) {
  const stem = name.replace(/\.[^.]+$/u, "");
  const extension =
    type === "image/avif"
      ? "avif"
      : type === "image/jpeg"
        ? "jpg"
        : type === "image/png"
          ? "png"
          : type === "image/webp"
            ? "webp"
            : type === "image/gif"
              ? "gif"
              : type === "image/svg+xml"
                ? "svg"
                : type === "image/bmp"
                  ? "bmp"
                  : type === "image/heic"
                    ? "heic"
                    : type === "image/heif"
                      ? "heif"
                      : (name.match(/\.([^.]+)$/u)?.[1] ?? "bin");
  return `${stem}-optimized.${extension}`;
}
