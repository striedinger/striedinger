"use client";
import type * as React from "react";

import { FilmIcon } from "@workspace/icons/film-icon";
import { Text } from "@workspace/ui/components/text";
import { cn } from "@workspace/ui/lib/utils";
import { useState } from "react";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { DecodedGif } from "./decode-gif";
import type { GifFramesMessageKey } from "./gif-frames-messages";

import {
  iosChipButtonClassName,
  iosFilledButtonClassName,
} from "../../../../../../components/ios/ios-button-styles";
import { IosFileDropZone } from "../../../../../../components/ios/ios-file-drop-zone";
import { IosListSection } from "../../../../../../components/ios/ios-list-section";
import { ToolFileButton } from "../../../../../../components/tools/tool-file-button";
import { ToolFilePicker } from "../../../../../../components/tools/tool-file-picker";
import { formatMessage } from "../../../../../../components/tools/tool-messages";
import { ToolNumberRow } from "../../../../../../components/tools/tool-number-row";
import { downloadBlob } from "../../../../../../lib/download-blob";
import { getBaseName } from "../../../../../../lib/tools/file-names";
import { runWorkerTask } from "../generators-shared/run-worker-task";
import { createFrameSheet, createFramesZip } from "./export-gif-frames";
import { GifFrameTile } from "./gif-frame-tile";
import { gifTooLargeMessage } from "./gif-too-large";

interface GifFrameExtractorProps {
  readonly messages: ToolMessages<GifFramesMessageKey>;
}

interface OpenedGif extends DecodedGif {
  readonly name: string;
}

const maxTiles = 300;

function createGifFramesWorker() {
  return new Worker(new URL("./gif-frames-worker.ts", import.meta.url), { type: "module" });
}

export function GifFrameExtractor({ messages }: GifFrameExtractorProps): React.JSX.Element {
  const [gif, setGif] = useState<OpenedGif>();
  const [selected, setSelected] = useState<ReadonlySet<number>>(new Set());
  const [columns, setColumns] = useState(Number.NaN);
  const [isBusy, setIsBusy] = useState(false);
  const [error, setError] = useState("");
  const frameCount = gif?.frames.length ?? 0;
  const autoColumns = Math.max(
    1,
    Math.ceil(Math.sqrt(selected.size > 0 ? selected.size : frameCount)),
  );

  async function openFile(file: File) {
    setIsBusy(true);
    setError("");
    try {
      const buffer = await file.arrayBuffer();
      const decoded = await runWorkerTask<DecodedGif>(createGifFramesWorker, buffer, {
        transfer: [buffer],
      });
      if (decoded.frames.length === 0) throw new Error("No frames");
      setGif({ ...decoded, name: getBaseName(file.name) });
      setSelected(new Set());
    } catch (decodeError) {
      setError(
        decodeError instanceof Error && decodeError.message === gifTooLargeMessage
          ? messages["This GIF is too large to split in the browser."]
          : messages["This file could not be read."],
      );
    } finally {
      setIsBusy(false);
    }
  }

  function openFirstFile(files: readonly File[]) {
    const [file] = files;
    if (file) void openFile(file);
  }

  function chosenFrames() {
    if (!gif) return [];
    return selected.size === 0
      ? gif.frames
      : gif.frames.filter(function isSelected(_, index) {
          return selected.has(index);
        });
  }

  async function runExport(exportFrames: (current: OpenedGif) => Promise<void>) {
    if (!gif) return;
    setIsBusy(true);
    try {
      await exportFrames(gif);
    } catch {
      setError(messages["This file could not be read."]);
    } finally {
      setIsBusy(false);
    }
  }

  const errorMessage = error ? (
    <Text role="alert" className="px-5 text-ios-footnote text-ios-red">
      {error}
    </Text>
  ) : null;

  if (!gif) {
    return (
      <>
        <ToolFilePicker
          accept="image/gif"
          icon={<FilmIcon />}
          labels={{
            choose: messages["Choose GIF"],
            description:
              messages[
                "Split an animated GIF into its frames, with transparency and disposal handled, then save them as PNGs or a sprite sheet."
              ],
            drop: messages["Drop files to add them"],
            note: messages["Your files stay on this device."],
            title: messages["Extract GIF frames"],
          }}
          onFiles={openFirstFile}
        />
        {isBusy ? (
          <Text aria-live="polite" className="px-5 text-ios-footnote text-ios-secondary-label">
            {messages["Processing…"]}
          </Text>
        ) : null}
        {errorMessage}
      </>
    );
  }

  const totalDuration = gif.frames.reduce(function sumDelays(total, frame) {
    return total + frame.delay;
  }, 0);

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3 px-1">
        <Text className="text-ios-subheadline text-ios-secondary-label tabular-nums">
          {formatMessage(messages["{count} frames · {width} × {height} px · {duration}"], {
            count: frameCount,
            width: gif.width,
            height: gif.height,
            duration: `${(totalDuration / 1000).toFixed(2)} s`,
          })}
        </Text>
        <ToolFileButton
          accept="image/gif"
          label={messages["Choose Another"]}
          onFiles={openFirstFile}
        />
      </div>
      {errorMessage}
      <section className="flex flex-col gap-2" aria-label={messages.Frames}>
        <div className="flex flex-wrap items-center justify-between gap-2 px-5">
          <Text
            as="h2"
            aria-live="polite"
            className="text-ios-subheadline font-semibold text-ios-secondary-label"
          >
            {messages.Frames} ·{" "}
            {formatMessage(messages["{count} selected"], { count: selected.size })}
          </Text>
          <span className="flex gap-2">
            <button
              type="button"
              className={iosChipButtonClassName}
              onClick={function selectAll() {
                setSelected(
                  new Set(
                    gif.frames.map(function selectIndex(_, index) {
                      return index;
                    }),
                  ),
                );
              }}
            >
              {messages["Select All"]}
            </button>
            <button
              type="button"
              disabled={selected.size === 0}
              className={iosChipButtonClassName}
              onClick={function selectNone() {
                setSelected(new Set());
              }}
            >
              {messages["Select None"]}
            </button>
          </span>
        </div>
        <ul className="m-0 grid list-none grid-cols-3 gap-2 p-0 sm:grid-cols-4 lg:grid-cols-6">
          {gif.frames.slice(0, maxTiles).map(function renderFrame(frame, index) {
            return (
              <GifFrameTile
                key={frame.frameNumber}
                frame={frame}
                width={gif.width}
                height={gif.height}
                label={formatMessage(messages["Frame {number}"], { number: frame.frameNumber })}
                delayLabel={formatMessage(messages["{value} ms"], { value: frame.delay })}
                selected={selected.has(index)}
                onToggle={function toggleFrame() {
                  const next = new Set(selected);
                  if (next.has(index)) next.delete(index);
                  else next.add(index);
                  setSelected(next);
                }}
              />
            );
          })}
        </ul>
        {frameCount > maxTiles ? (
          <Text className="px-5 text-ios-footnote text-ios-secondary-label">
            {formatMessage(messages["Showing the first {count} frames."], { count: maxTiles })}
          </Text>
        ) : null}
      </section>
      <IosListSection
        className="px-0"
        header={messages.Export}
        footer={messages["Exports use the selected frames, or every frame when none are selected."]}
      >
        <ToolNumberRow
          label={messages["Sprite Sheet Columns"]}
          min={1}
          max={100}
          step={1}
          value={Number.isNaN(columns) ? autoColumns : columns}
          onChange={setColumns}
        />
      </IosListSection>
      <div className="grid gap-3 sm:grid-cols-2">
        <button
          type="button"
          disabled={isBusy}
          className={iosFilledButtonClassName}
          onClick={function downloadPngs() {
            void runExport(async function exportPngs(current) {
              const zip = await createFramesZip(
                chosenFrames(),
                current.width,
                current.height,
                current.name,
              );
              downloadBlob(zip, `${current.name}-frames.zip`);
            });
          }}
        >
          {isBusy ? messages["Processing…"] : messages["Download PNGs"]}
        </button>
        <button
          type="button"
          disabled={isBusy}
          className={cn(iosFilledButtonClassName, "bg-ios-fill text-ios-tint shadow-none")}
          onClick={function downloadSheet() {
            void runExport(async function exportSheet(current) {
              const sheet = await createFrameSheet(
                chosenFrames(),
                current.width,
                current.height,
                Number.isNaN(columns) ? autoColumns : Math.max(1, Math.round(columns)),
              );
              downloadBlob(sheet, `${current.name}-sprite-sheet.png`);
            });
          }}
        >
          {messages["Download Sprite Sheet"]}
        </button>
      </div>
      <IosFileDropZone label={messages["Drop files to add them"]} onFiles={openFirstFile} />
    </>
  );
}
