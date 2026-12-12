"use client";
import type * as React from "react";

import { FilmIcon } from "@workspace/icons/film-icon";
import { Text } from "@workspace/ui/components/text";
import { cn } from "@workspace/ui/lib/utils";
import { useState } from "react";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { GifMakerMessageKey } from "./gif-maker-messages";
import type { GifEncodeRequest } from "./gif-maker-worker";

import { BlobImage } from "../../../../../../components/blob-image";
import {
  iosChipButtonClassName,
  iosFilledButtonClassName,
} from "../../../../../../components/ios/ios-button-styles";
import { IosFileDropZone } from "../../../../../../components/ios/ios-file-drop-zone";
import { IosFloatingActionBar } from "../../../../../../components/ios/ios-floating-action-bar";
import { ToolFileButton } from "../../../../../../components/tools/tool-file-button";
import { ToolFilePicker } from "../../../../../../components/tools/tool-file-picker";
import { formatMessage } from "../../../../../../components/tools/tool-messages";
import { ToolPreviewSurface } from "../../../../../../components/tools/tool-preview-surface";
import { localBytes } from "../../../../../../lib/array-buffers";
import { processBatch } from "../../../../../../lib/batch";
import { downloadBlob } from "../../../../../../lib/download-blob";
import { formatBytes } from "../../../../../../lib/format-bytes";
import { loadImageBitmap } from "../../../../../../lib/tools/images";
import { fitWithin } from "../generators-shared/fit-size";
import { runWorkerTask } from "../generators-shared/run-worker-task";
import { GifFrameRow, type GifFrame } from "./gif-frame-row";
import { GifMakerSettings } from "./gif-maker-settings";
import { defaultGifSettings, type GifSettings } from "./gif-settings";
import { framesPerSecondToDelay, toGifDelay } from "./gif-timing";
import { optimizeGif } from "./optimize-gif";
import { prepareGifFrames } from "./prepare-gif-frames";

interface GifMakerProps {
  readonly messages: ToolMessages<GifMakerMessageKey>;
}

interface GifResult {
  readonly blob: Blob;
  readonly frames: number;
  readonly height: number;
  readonly width: number;
}

const maxFrames = 150;
const maxTotalPixels = 90_000_000;
const maxOutputSide = 1600;

async function loadFrameBitmap(file: File) {
  const bitmap = await loadImageBitmap(file);
  const scale = maxOutputSide / Math.min(bitmap.width, bitmap.height);
  if (scale >= 1) return bitmap;
  try {
    return await createImageBitmap(bitmap, {
      resizeHeight: Math.max(1, Math.round(bitmap.height * scale)),
      resizeQuality: "high",
      resizeWidth: Math.max(1, Math.round(bitmap.width * scale)),
    });
  } finally {
    bitmap.close();
  }
}

function createGifWorker() {
  return new Worker(new URL("./gif-maker-worker.ts", import.meta.url), { type: "module" });
}

export function GifMaker({ messages }: GifMakerProps): React.JSX.Element {
  const [frames, setFrames] = useState<GifFrame[]>([]);
  const [settings, setSettings] = useState<GifSettings>(defaultGifSettings);
  const [progress, setProgress] = useState<number>();
  const [isOptimizing, setIsOptimizing] = useState(false);
  const [result, setResult] = useState<GifResult>();
  const [error, setError] = useState("");
  const defaultDelay =
    settings.timing === "fps" ? framesPerSecondToDelay(settings.fps) : toGifDelay(settings.delay);
  const isBusy = progress !== undefined || isOptimizing;

  async function addFiles(files: readonly File[]) {
    const accepted = files
      .filter(function isImage(file) {
        return file.type.startsWith("image/");
      })
      .slice(0, Math.max(0, maxFrames - frames.length));
    const loaded: GifFrame[] = [];
    for await (const file of processBatch(accepted)) {
      try {
        loaded.push({ bitmap: await loadFrameBitmap(file), file, id: crypto.randomUUID() });
      } catch {
        setError(messages["This file could not be read."]);
      }
    }
    const [first] = loaded;
    if (frames.length === 0 && first) {
      const size = fitWithin(first.bitmap.width, first.bitmap.height, 480, 480);
      setSettings({ ...settings, width: size.width, height: size.height });
    }
    setFrames(function appendFrames<Item extends GifFrame>(current: readonly Readonly<Item>[]) {
      const room = Math.max(0, maxFrames - current.length);
      for (const frame of loaded.slice(room)) frame.bitmap.close();
      return [...current, ...loaded.slice(0, room)];
    });
  }

  function addFileList(files: readonly File[]) {
    void addFiles(files);
  }

  function updateFrame(id: string, update: Partial<GifFrame>) {
    setFrames(
      frames.map(function updateMatching(frame) {
        return frame.id === id ? { ...frame, ...update } : frame;
      }),
    );
  }

  function moveFrame(index: number, offset: -1 | 1) {
    const target = index + offset;
    const moved = frames.slice();
    const [frame] = moved.splice(index, 1);
    if (!frame || target < 0 || target > frames.length - 1) return;
    moved.splice(target, 0, frame);
    setFrames(moved);
  }

  function removeFrame(id: string) {
    setFrames(
      frames.filter(function keepFrame(frame) {
        if (frame.id === id) frame.bitmap.close();
        return frame.id !== id;
      }),
    );
  }

  async function createGif() {
    const width = Math.round(settings.width);
    const height = Math.round(settings.height);
    if (!(width > 0 && height > 0) || width * height * frames.length > maxTotalPixels) {
      setError(messages["Too many frames at this size. Make the GIF smaller or remove frames."]);
      return;
    }
    setError("");
    setProgress(0);
    try {
      const prepared = await prepareGifFrames(frames, { ...settings, width, height });
      const bytes = await runWorkerTask<Uint8Array, number>(
        createGifWorker,
        {
          colors: settings.colors,
          dither: settings.dither,
          frames: prepared,
          height,
          paletteMode: settings.paletteMode,
          playCount: settings.playCount,
          transparent: settings.transparent,
          width,
        } satisfies GifEncodeRequest,
        {
          onProgress: setProgress,
          transfer: prepared.map(function selectBuffer(frame) {
            return frame.pixels.buffer;
          }),
        },
      );
      setProgress(undefined);
      let blob = new Blob([localBytes(bytes)], { type: "image/gif" });
      if (settings.optimize) {
        setIsOptimizing(true);
        blob = await optimizeGif(blob, settings.lossy);
      }
      setResult({ blob, frames: frames.length, height, width });
    } catch {
      setError(messages["Something went wrong. Try again."]);
    } finally {
      setProgress(undefined);
      setIsOptimizing(false);
    }
  }

  if (frames.length === 0) {
    return (
      <>
        <ToolFilePicker
          accept="image/*"
          multiple
          icon={<FilmIcon />}
          labels={{
            choose: messages["Choose Images"],
            description:
              messages[
                "Add images in the order they should play. Reorder them, set the timing and size, then create the GIF."
              ],
            drop: messages["Drop files to add them"],
            note: messages["Your files stay on this device."],
            title: messages["Make an animated GIF"],
          }}
          onFiles={addFileList}
        />
        {error ? (
          <Text role="alert" className="px-5 text-ios-footnote text-ios-red">
            {error}
          </Text>
        ) : null}
      </>
    );
  }

  return (
    <div className="grid gap-6 pb-24 lg:grid-cols-2 lg:items-start">
      <div className="flex flex-col gap-6">
        {result ? (
          <section className="flex flex-col gap-2" aria-label={messages.Result} aria-live="polite">
            <ToolPreviewSurface>
              <BlobImage
                alt={messages["Animated GIF preview"]}
                blob={result.blob}
                className="max-h-96 max-w-full object-contain"
              />
            </ToolPreviewSurface>
            <div className="flex items-center justify-between gap-3 px-5">
              <Text className="text-ios-footnote text-ios-secondary-label tabular-nums">
                {formatMessage(messages["{width} × {height} px · {frames} frames · {size}"], {
                  width: result.width,
                  height: result.height,
                  frames: result.frames,
                  size: formatBytes(result.blob.size),
                })}
              </Text>
              <button
                type="button"
                className={iosChipButtonClassName}
                onClick={function downloadGif() {
                  downloadBlob(result.blob, "animation.gif");
                }}
              >
                {messages.Download}
              </button>
            </div>
          </section>
        ) : null}
        <section className="flex flex-col" aria-label={messages.Frames}>
          <div className="flex items-center justify-between gap-3 px-5 pb-1.5">
            <Text as="h2" className="text-ios-subheadline font-semibold text-ios-secondary-label">
              {messages.Frames} ({frames.length})
            </Text>
            <div className="flex gap-2">
              <ToolFileButton
                accept="image/*"
                multiple
                label={messages["Add More"]}
                onFiles={addFileList}
              />
              <button
                type="button"
                className={cn(iosChipButtonClassName, "text-ios-red")}
                onClick={function clearFrames() {
                  for (const frame of frames) frame.bitmap.close();
                  setFrames([]);
                  setResult(undefined);
                }}
              >
                {messages.Clear}
              </button>
            </div>
          </div>
          <ol className="m-0 flex max-h-128 list-none flex-col overflow-y-auto rounded-ios-xl bg-ios-grouped-cell p-0">
            {frames.map(function renderFrame(frame, index) {
              return (
                <GifFrameRow
                  key={frame.id}
                  frame={frame}
                  index={index}
                  isFirst={index === 0}
                  isLast={index === frames.length - 1}
                  defaultDelay={defaultDelay}
                  messages={messages}
                  onDelayChange={function changeDelay(delay) {
                    updateFrame(frame.id, delay === undefined ? { delay: undefined } : { delay });
                  }}
                  onMove={function move(offset) {
                    moveFrame(index, offset);
                  }}
                  onRemove={function remove() {
                    removeFrame(frame.id);
                  }}
                />
              );
            })}
          </ol>
        </section>
      </div>
      <div className="flex flex-col gap-6">
        <GifMakerSettings
          messages={messages}
          settings={settings}
          onChange={function updateSettings(update) {
            setSettings({ ...settings, ...update });
          }}
        />
        {error ? (
          <Text role="alert" className="px-5 text-ios-footnote text-ios-red">
            {error}
          </Text>
        ) : null}
      </div>
      <IosFileDropZone label={messages["Drop files to add them"]} onFiles={addFileList} />
      <IosFloatingActionBar>
        <button
          type="button"
          disabled={isBusy}
          className={cn(iosFilledButtonClassName, "pointer-events-auto w-full max-w-sm")}
          onClick={function startCreating() {
            void createGif();
          }}
        >
          <span aria-live="polite">
            {isOptimizing
              ? messages["Optimizing…"]
              : progress === undefined
                ? messages["Create GIF"]
                : formatMessage(messages["Creating… {percent}%"], {
                    percent: Math.round(progress * 100),
                  })}
          </span>
        </button>
      </IosFloatingActionBar>
    </div>
  );
}
