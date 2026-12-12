"use client";
import type * as React from "react";

import { PhotoIcon } from "@workspace/icons/photo-icon";
import { Text } from "@workspace/ui/components/text";
import { cn } from "@workspace/ui/lib/utils";
import { useState } from "react";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { CollectedImage } from "../batch-shared/use-image-collection";
import type { ImageTransformMessageKey } from "./image-transform-messages";

import { iosFilledButtonClassName } from "../../../../../../components/ios/ios-button-styles";
import { IosFloatingActionBar } from "../../../../../../components/ios/ios-floating-action-bar";
import { ToolFilePicker } from "../../../../../../components/tools/tool-file-picker";
import { formatMessage } from "../../../../../../components/tools/tool-messages";
import { downloadBlob } from "../../../../../../lib/download-blob";
import { getBaseName } from "../../../../../../lib/tools/file-names";
import { getCanvasLimits } from "../batch-shared/canvas-limits";
import { CollectionNoticeText } from "../batch-shared/collection-notice-text";
import { downloadOutputs } from "../batch-shared/download-outputs";
import { ImageCollectionHeader } from "../batch-shared/image-collection-header";
import { useBatchRun } from "../batch-shared/use-batch-run";
import { useImageCollection } from "../batch-shared/use-image-collection";
import { useWorkerRunner } from "../batch-shared/use-worker-runner";
import { createWorkerRunner } from "../batch-shared/worker-runner";
import { transformImage, type TransformRequest, type TransformResult } from "./render-transform";
import { defaultTransformSettings, type TransformSettings } from "./transform-settings";
import { TransformSettingsSection } from "./transform-settings-section";
import { TransformThumbnail } from "./transform-thumbnail";

const maxFiles = 100;
const thumbnailSide = 320;

function createTransformRunner() {
  return createWorkerRunner<TransformRequest, TransformResult>(function startTransformWorker() {
    return new Worker(new URL("./transform-worker.ts", import.meta.url), { type: "module" });
  }, transformImage);
}

function createOutputName(image: CollectedImage, result: TransformResult) {
  const extension =
    result.blob.type === "image/jpeg" ? "jpg" : result.blob.type === "image/webp" ? "webp" : "png";
  return `${getBaseName(image.file.name)}-edited.${extension}`;
}

function getFill(settings: TransformSettings) {
  return settings.transparentFill ? null : settings.fillColor;
}

interface ImageTransformProps {
  readonly messages: ToolMessages<ImageTransformMessageKey>;
}

export function ImageTransform({ messages }: ImageTransformProps): React.JSX.Element {
  const collection = useImageCollection({ bitmapMaxSide: thumbnailSide, maxFiles });
  const [settings, setSettings] = useState<TransformSettings>(defaultTransformSettings);
  const [isZipping, setIsZipping] = useState(false);
  const [hasDownloadFailed, setHasDownloadFailed] = useState(false);
  const batch = useBatchRun<CollectedImage, TransformResult>();
  const runTransform = useWorkerRunner(createTransformRunner);
  const { images } = collection;
  const finishedCount = images.filter(function isDone(image) {
    return batch.outcomes[image.id]?.status === "done";
  }).length;
  const isFinished = finishedCount > 0 && !batch.isRunning;
  const noticeLabels = {
    rejected: messages["Files that could not be read: {count}"],
    skipped: messages["Files over the limit of {max} that were skipped: {count}"],
  };

  function updateSettings(patch: Partial<TransformSettings>) {
    setSettings(function mergeSettings(current) {
      return { ...current, ...patch };
    });
    batch.reset();
  }

  function addFiles(files: readonly File[]) {
    batch.reset();
    void collection.add(files);
  }

  function startTransforming() {
    const limits = getCanvasLimits();
    setHasDownloadFailed(false);
    void batch.run(
      images,
      function transformOne(image) {
        return runTransform({
          file: image.file,
          fill: getFill(settings),
          format: settings.format,
          limits,
          options: settings,
          quality: settings.quality,
        });
      },
      function describeError(error) {
        return error instanceof Error && error.message === "too-large"
          ? messages["This image is too large for this browser."]
          : messages["This file could not be read."];
      },
    );
  }

  async function downloadAll() {
    const files = images.flatMap(function collectOutput(image) {
      const outcome = batch.outcomes[image.id];
      return outcome?.status === "done"
        ? [{ data: outcome.result.blob, name: createOutputName(image, outcome.result) }]
        : [];
    });
    setIsZipping(true);
    setHasDownloadFailed(false);
    try {
      await downloadOutputs(files, "edited-images.zip");
    } catch {
      setHasDownloadFailed(true);
    } finally {
      setIsZipping(false);
    }
  }

  if (images.length === 0 && !collection.isLoading) {
    return (
      <>
        <ToolFilePicker
          accept="image/*"
          multiple
          icon={<PhotoIcon />}
          labels={{
            choose: messages["Select Images"],
            description:
              messages["Rotate, flip, and crop many images to the same ratio in one go."],
            drop: messages["Drop files to add them"],
            note: messages["Your files stay on this device."],
            title: messages["Add images to transform"],
          }}
          onFiles={addFiles}
        />
        <CollectionNoticeText
          labels={noticeLabels}
          maxFiles={maxFiles}
          notice={collection.notice}
        />
      </>
    );
  }

  const primaryLabel = batch.progress
    ? formatMessage(messages["Saving {done} of {total}…"], batch.progress)
    : isFinished
      ? finishedCount > 1
        ? messages["Download ZIP"]
        : messages.Download
      : images.length === 1
        ? messages["Apply to Image"]
        : formatMessage(messages["Apply to {count} Images"], { count: images.length });

  return (
    <div className="flex flex-col gap-6 pb-24">
      <ImageCollectionHeader
        labels={{
          add: messages["Add More"],
          clear: messages.Clear,
          drop: messages["Drop files to add them"],
          summary: collection.isLoading
            ? messages["Processing…"]
            : formatMessage(messages["Images: {count}"], { count: images.length }),
        }}
        onClear={function clearImages() {
          batch.reset();
          collection.clear();
        }}
        onFiles={addFiles}
      />
      <CollectionNoticeText labels={noticeLabels} maxFiles={maxFiles} notice={collection.notice} />
      <ul aria-label={messages.Preview} className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        {images.map(function renderImage(image) {
          const outcome = batch.outcomes[image.id];
          return (
            <TransformThumbnail
              key={image.id}
              image={image}
              options={settings}
              fill={getFill(settings)}
              outcome={outcome}
              labels={{ download: messages.Download, remove: messages.Remove }}
              onDownload={function downloadOne() {
                if (outcome?.status === "done") {
                  downloadBlob(outcome.result.blob, createOutputName(image, outcome.result));
                }
              }}
              onRemove={function removeImage() {
                batch.reset();
                collection.remove(image.id);
              }}
            />
          );
        })}
      </ul>
      <TransformSettingsSection messages={messages} settings={settings} onChange={updateSettings} />
      {hasDownloadFailed ? (
        <Text role="alert" className="px-5 text-ios-footnote text-ios-red">
          {messages["Something went wrong. Try again."]}
        </Text>
      ) : null}
      <IosFloatingActionBar>
        <button
          type="button"
          disabled={batch.isRunning || collection.isLoading || isZipping}
          aria-live="polite"
          className={cn(iosFilledButtonClassName, "pointer-events-auto w-full max-w-sm")}
          onClick={
            isFinished
              ? function startDownload() {
                  void downloadAll();
                }
              : startTransforming
          }
        >
          {primaryLabel}
        </button>
      </IosFloatingActionBar>
    </div>
  );
}
