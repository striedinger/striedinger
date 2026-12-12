"use client";
import type * as React from "react";

import { PhotoIcon } from "@workspace/icons/photo-icon";
import { Text } from "@workspace/ui/components/text";
import { cn } from "@workspace/ui/lib/utils";
import { useState } from "react";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { ImageResizeMessageKey } from "./image-resize-messages";

import { iosFilledButtonClassName } from "../../../../../../components/ios/ios-button-styles";
import { IosFloatingActionBar } from "../../../../../../components/ios/ios-floating-action-bar";
import { IosListSection } from "../../../../../../components/ios/ios-list-section";
import { ToolFilePicker } from "../../../../../../components/tools/tool-file-picker";
import { formatMessage } from "../../../../../../components/tools/tool-messages";
import { downloadBlob } from "../../../../../../lib/download-blob";
import { getBaseName } from "../../../../../../lib/tools/file-names";
import { getImageExtension } from "../../../../../../lib/tools/images";
import { getCanvasLimits } from "../batch-shared/canvas-limits";
import { CollectionNoticeText } from "../batch-shared/collection-notice-text";
import { downloadOutputs } from "../batch-shared/download-outputs";
import { ImageCollectionHeader } from "../batch-shared/image-collection-header";
import { useBatchRun } from "../batch-shared/use-batch-run";
import { useImageCollection, type CollectedImage } from "../batch-shared/use-image-collection";
import { useWorkerRunner } from "../batch-shared/use-worker-runner";
import { createWorkerRunner } from "../batch-shared/worker-runner";
import { ResizeFileRow } from "./resize-file-row";
import { planResize } from "./resize-geometry";
import { resizeImage, type ResizeRequest, type ResizeResult } from "./resize-image";
import { defaultResizeSettings, type ResizeSettings } from "./resize-settings";
import { ResizeSettingsSection } from "./resize-settings-section";

const maxFiles = 100;

function createResizeRunner() {
  return createWorkerRunner<ResizeRequest, ResizeResult>(function startResizeWorker() {
    return new Worker(new URL("./resize-worker.ts", import.meta.url), { type: "module" });
  }, resizeImage);
}

function createOutputName(image: CollectedImage, result: ResizeResult) {
  const extension = getImageExtension(
    result.blob.type === "image/jpeg" || result.blob.type === "image/webp"
      ? result.blob.type
      : "image/png",
  );
  return `${getBaseName(image.file.name)}-${result.width}x${result.height}.${extension}`;
}

interface ImageResizeProps {
  readonly messages: ToolMessages<ImageResizeMessageKey>;
}

export function ImageResize({ messages }: ImageResizeProps): React.JSX.Element {
  const collection = useImageCollection({ maxFiles });
  const [settings, setSettings] = useState<ResizeSettings>(defaultResizeSettings);
  const [isZipping, setIsZipping] = useState(false);
  const [hasDownloadFailed, setHasDownloadFailed] = useState(false);
  const batch = useBatchRun<CollectedImage, ResizeResult>();
  const runResize = useWorkerRunner(createResizeRunner);
  const { images } = collection;
  const firstImage = images[0];
  const referenceRatio = firstImage ? firstImage.width / firstImage.height : 4 / 3;
  const finishedCount = images.filter(function isDone(image) {
    return batch.outcomes[image.id]?.status === "done";
  }).length;
  const isFinished = images.length > 0 && finishedCount > 0 && !batch.isRunning;

  function updateSettings(patch: Partial<ResizeSettings>) {
    setSettings(function mergeSettings(current) {
      return { ...current, ...patch };
    });
    batch.reset();
  }

  function addFiles(files: readonly File[]) {
    batch.reset();
    void collection.add(files);
  }

  function describeError(error: unknown) {
    return error instanceof Error && error.message === "too-large"
      ? messages["Too large for this browser. Try a smaller size."]
      : messages["This file could not be read."];
  }

  function startResizing() {
    const limits = getCanvasLimits();
    setHasDownloadFailed(false);
    void batch.run(
      images,
      function resizeOne(image) {
        return runResize({
          background:
            settings.mode === "fit" && settings.fit === "contain" && !settings.transparentBackground
              ? settings.background
              : null,
          file: image.file,
          format: settings.format,
          limits,
          options: settings,
          quality: settings.quality,
        });
      },
      describeError,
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
      await downloadOutputs(files, "resized-images.zip");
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
              messages["Resize one image or a whole batch by pixels, percentage, or to fit a box."],
            drop: messages["Drop files to add them"],
            note: messages["Your files stay on this device."],
            title: messages["Add images to resize"],
          }}
          onFiles={addFiles}
        />
        <CollectionNoticeText
          labels={{
            rejected: messages["Files that could not be read: {count}"],
            skipped: messages["Files over the limit of {max} that were skipped: {count}"],
          }}
          maxFiles={maxFiles}
          notice={collection.notice}
        />
      </>
    );
  }

  const primaryLabel = batch.progress
    ? formatMessage(messages["Resizing {done} of {total}…"], batch.progress)
    : isFinished
      ? finishedCount > 1
        ? messages["Download ZIP"]
        : messages.Download
      : images.length === 1
        ? messages["Resize Image"]
        : formatMessage(messages["Resize {count} Images"], { count: images.length });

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
      <CollectionNoticeText
        labels={{
          rejected: messages["Files that could not be read: {count}"],
          skipped: messages["Files over the limit of {max} that were skipped: {count}"],
        }}
        maxFiles={maxFiles}
        notice={collection.notice}
      />
      <IosListSection className="px-0" label={messages.Files}>
        {images.map(function renderImage(image) {
          const outcome = batch.outcomes[image.id];
          return (
            <ResizeFileRow
              key={image.id}
              image={image}
              outcome={outcome}
              plannedSize={planResize(image.width, image.height, settings)}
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
      </IosListSection>
      <ResizeSettingsSection
        messages={messages}
        settings={settings}
        referenceRatio={referenceRatio}
        onChange={updateSettings}
      />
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
              : startResizing
          }
        >
          {primaryLabel}
        </button>
      </IosFloatingActionBar>
    </div>
  );
}
