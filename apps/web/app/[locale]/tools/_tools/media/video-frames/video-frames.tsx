"use client";
import type * as React from "react";

import { FilmIcon } from "@workspace/icons/film-icon";
import { Text } from "@workspace/ui/components/text";
import { useEffect, useRef, useState } from "react";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { VideoInfo } from "../shared/read-video-info";
import type { VideoFramesMessageKey } from "./video-frames-messages";
import type { FrameImageType, FramesReply, FramesRequest } from "./video-frames-worker";

import { IosListSection } from "../../../../../../components/ios/ios-list-section";
import { IosSegmentedControl } from "../../../../../../components/ios/ios-segmented-control";
import { IosSwitchRow } from "../../../../../../components/ios/ios-switch-row";
import { ToolFilePicker } from "../../../../../../components/tools/tool-file-picker";
import { formatMessage } from "../../../../../../components/tools/tool-messages";
import { ToolSelectRow } from "../../../../../../components/tools/tool-select-row";
import { ToolSliderRow } from "../../../../../../components/tools/tool-slider-row";
import { downloadBlob } from "../../../../../../lib/download-blob";
import { createZip } from "../../../../../../lib/tools/create-zip";
import { getBaseName } from "../../../../../../lib/tools/file-names";
import { getImageExtension } from "../../../../../../lib/tools/images";
import { hasText } from "../../../../../../lib/values";
import { formatTime } from "../shared/format-time";
import { ListActionRow } from "../shared/list-action-row";
import { MediaFileHeader } from "../shared/media-file-header";
import { readVideoInfo } from "../shared/read-video-info";
import { usePreviewCaptions } from "../shared/use-preview-captions";
import { evenlySpacedTimestamps, formatFrameTime, intervalTimestamps } from "./frame-timestamps";
import { VideoDetailsSection } from "./video-details-section";

interface VideoFramesProps {
  readonly messages: ToolMessages<VideoFramesMessageKey>;
}

interface OpenedVideo {
  readonly file: File;
  readonly info: VideoInfo;
}

type ExportMode = "interval" | "count";

const acceptedFiles = "video/*,.mkv,.mov,.webm";
const imageTypes = ["image/png", "image/jpeg", "image/webp"] as const;
const gridWidths = ["1280", "1920", "2560", "3840"] as const;

function formatSeconds(value: number) {
  return `${value} s`;
}

function formatPercent(value: number) {
  return `${Math.round(value * 100)}%`;
}

export function VideoFrames({ messages }: VideoFramesProps): React.JSX.Element {
  const [opened, setOpened] = useState<OpenedVideo | null>(null);
  const {
    attach: attachCaptions,
    picker: captionPicker,
    file: captionFile,
  } = usePreviewCaptions(opened?.file, messages["Video preview"], false);
  const [error, setError] = useState<string | null>(null);
  const [currentTime, setCurrentTime] = useState(0);
  const [imageType, setImageType] = useState<FrameImageType>("image/png");
  const [quality, setQuality] = useState(0.9);
  const [mode, setMode] = useState<ExportMode>("count");
  const [intervalSeconds, setIntervalSeconds] = useState(5);
  const [frameCount, setFrameCount] = useState(12);
  const [rows, setRows] = useState(4);
  const [columns, setColumns] = useState(4);
  const [gridWidth, setGridWidth] = useState<(typeof gridWidths)[number]>("1920");
  const [showTimestamps, setShowTimestamps] = useState(true);
  const [showDetails, setShowDetails] = useState(true);
  const [progress, setProgress] = useState<{
    readonly done: number;
    readonly total: number;
  } | null>(null);
  const workerRef = useRef<Worker | null>(null);
  const pendingRequestRef = useRef<((reply: FramesReply | null) => void) | null>(null);
  const requestIdRef = useRef(0);
  const openRequestRef = useRef(0);

  function stopWorker() {
    workerRef.current?.terminate();
    workerRef.current = null;
    pendingRequestRef.current?.(null);
  }

  useEffect(function releaseWhenHidden() {
    return function release() {
      workerRef.current?.terminate();
      workerRef.current = null;
      pendingRequestRef.current?.(null);
      setProgress(null);
    };
  }, []);

  async function openFile(files: readonly File[]) {
    const [file] = files;
    if (!file) return;
    setError(null);
    stopWorker();
    requestIdRef.current += 1;
    openRequestRef.current += 1;
    const request = openRequestRef.current;
    setProgress(null);
    try {
      const info = await readVideoInfo(file);
      if (request !== openRequestRef.current) return;
      setOpened({ file, info });
      setCurrentTime(0);
    } catch {
      setError(messages["This video could not be opened."]);
    }
  }

  function runRequest(request: FramesRequest) {
    workerRef.current ??= new Worker(new URL("./video-frames-worker.ts", import.meta.url), {
      type: "module",
    });
    const worker = workerRef.current;
    pendingRequestRef.current?.(null);
    setError(null);
    setProgress({ done: 0, total: request.timestamps.length });
    return new Promise<FramesReply | null>(function waitForReply(resolve) {
      function settle(reply: FramesReply | null) {
        worker.removeEventListener("message", handleReply);
        worker.removeEventListener("error", handleFailure);
        if (pendingRequestRef.current === settle) pendingRequestRef.current = null;
        resolve(reply);
      }
      function handleReply(event: { readonly data: FramesReply }) {
        const message = event.data;
        if (message.id !== request.id) return;
        if (message.kind === "progress") {
          setProgress({ done: message.done, total: message.total });
          return;
        }
        setProgress(null);
        if (message.kind === "error") setError(messages["Something went wrong. Try again."]);
        settle(message);
      }
      function handleFailure() {
        if (workerRef.current === worker) {
          worker.terminate();
          workerRef.current = null;
        }
        setProgress(null);
        setError(messages["Something went wrong. Try again."]);
        settle(null);
      }
      pendingRequestRef.current = settle;
      worker.addEventListener("message", handleReply);
      worker.addEventListener("error", handleFailure);
      worker.postMessage(request, []);
    });
  }

  function cancel() {
    stopWorker();
    requestIdRef.current += 1;
    setProgress(null);
  }

  if (!opened) {
    return (
      <div className="flex flex-col gap-4">
        <ToolFilePicker
          accept={acceptedFiles}
          icon={<FilmIcon />}
          labels={{
            choose: messages["Choose Video"],
            description:
              messages[
                "See its details, and save single frames, sets of frames, or a thumbnail grid."
              ],
            drop: messages["Drop a video to open it"],
            note: messages["Your files stay on this device."],
            title: messages["Inspect a video"],
          }}
          onFiles={function open(files) {
            void openFile(files);
          }}
        />
        {hasText(error) ? (
          <Text role="alert" className="px-5 text-center text-ios-footnote text-ios-red">
            {error}
          </Text>
        ) : null}
      </div>
    );
  }

  const { file, info } = opened;
  const stem = getBaseName(file.name);
  const extension = getImageExtension(imageType);
  const exportTimestamps =
    mode === "interval"
      ? intervalTimestamps(info.duration, intervalSeconds)
      : evenlySpacedTimestamps(info.duration, frameCount);
  const isBusy = progress !== null;

  function nextId() {
    requestIdRef.current += 1;
    return requestIdRef.current;
  }

  async function saveCurrentFrame() {
    const reply = await runRequest({
      file,
      id: nextId(),
      kind: "frames",
      quality,
      timestamps: [currentTime],
      type: imageType,
    });
    const frame = reply?.kind === "frames" ? reply.frames[0] : undefined;
    if (frame)
      downloadBlob(frame.blob, `${stem}-${formatFrameTime(frame.time, "-", true)}.${extension}`);
  }

  async function exportFrames() {
    const reply = await runRequest({
      file,
      id: nextId(),
      kind: "frames",
      quality,
      timestamps: exportTimestamps,
      type: imageType,
    });
    if (reply?.kind !== "frames") return;
    try {
      const zip = await createZip(
        reply.frames.map(function toEntry(frame, index) {
          const number = String(index + 1).padStart(3, "0");
          return {
            data: frame.blob,
            name: `${stem}-${number}-${formatFrameTime(frame.time, "-", true)}.${extension}`,
          };
        }),
      );
      downloadBlob(zip, `${stem}-frames.zip`);
    } catch {
      setError(messages["Something went wrong. Try again."]);
    }
  }

  async function saveGrid() {
    const header = showDetails
      ? [
          file.name,
          [
            formatTime(info.duration, false),
            `${info.displayWidth}×${info.displayHeight}`,
            info.frameRate === null ? null : `${info.frameRate.toFixed(2)} fps`,
            info.videoCodec?.toUpperCase() ?? null,
          ]
            .filter(Boolean)
            .join(" · "),
        ]
      : [];
    const reply = await runRequest({
      columns,
      file,
      header,
      id: nextId(),
      kind: "grid",
      quality,
      rows,
      showTimestamps,
      timestamps: evenlySpacedTimestamps(info.duration, rows * columns),
      type: imageType,
      width: Number(gridWidth),
    });
    if (reply?.kind === "grid") downloadBlob(reply.blob, `${stem}-grid.${extension}`);
  }

  return (
    <div className="flex flex-col gap-6 pb-10">
      <MediaFileHeader
        accept={acceptedFiles}
        chooseLabel={messages["Choose Another"]}
        file={file}
        detail={`${formatTime(info.duration)} · ${info.displayWidth}×${info.displayHeight}`}
        onFiles={function open(files) {
          void openFile(files);
        }}
      />

      <video
        aria-label={messages["Video preview"]}
        controls
        playsInline
        preload="auto"
        ref={function showVideo<VideoType extends HTMLVideoElement>(
          video: Readonly<VideoType> | null,
        ): (() => void) | undefined {
          if (!video) return undefined;
          const url = URL.createObjectURL(file);
          video.setAttribute("src", url);
          return function releaseVideoUrl() {
            video.removeAttribute("src");
            video.load();
            URL.revokeObjectURL(url);
          };
        }}
        className="mx-4 max-h-[60vh] rounded-ios-xl bg-black shadow-ios-raised"
        onTimeUpdate={function followTime<EventType extends React.SyntheticEvent<HTMLVideoElement>>(
          event: Readonly<EventType>,
        ) {
          setCurrentTime(event.currentTarget.currentTime);
        }}
        onLoadedMetadata={function restorePosition<
          EventType extends React.SyntheticEvent<HTMLVideoElement>,
        >(event: Readonly<EventType>) {
          event.currentTarget.currentTime = currentTime;
        }}
        onSeeked={function followSeek<EventType extends React.SyntheticEvent<HTMLVideoElement>>(
          event: Readonly<EventType>,
        ) {
          setCurrentTime(event.currentTarget.currentTime);
        }}
      >
        <track
          kind="captions"
          label={captionFile?.name ?? "WebVTT"}
          default={Boolean(captionFile)}
          ref={attachCaptions}
        />
      </video>
      {captionPicker}
      {isBusy ? (
        <div className="mx-4 flex items-center gap-3" aria-live="polite">
          <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-ios-fill">
            <progress className="sr-only" max={progress.total} value={progress.done} />
            <div
              className="h-full origin-left rounded-full bg-ios-tint transition-transform"
              style={{
                transform: `scaleX(${progress.total > 0 ? progress.done / progress.total : 0})`,
              }}
            />
          </div>
          <Text className="text-ios-footnote text-ios-secondary-label tabular-nums">
            {formatMessage(messages["Exporting… {done} of {total}"], progress)}
          </Text>
          <button type="button" className="text-ios-body text-ios-red" onClick={cancel}>
            {messages.Cancel}
          </button>
        </div>
      ) : null}
      {hasText(error) ? (
        <Text role="alert" className="px-5 text-ios-footnote text-ios-red">
          {error}
        </Text>
      ) : null}
      <div className="grid gap-6 lg:grid-cols-2">
        <div className="flex flex-col gap-6">
          <IosListSection className="px-0" header={messages["Image Format"]}>
            <ToolSelectRow
              label={messages.Format}
              value={imageType}
              options={imageTypes.map(function createOption(value) {
                return { label: getImageExtension(value).toUpperCase(), value };
              })}
              onChange={setImageType}
            />
            {imageType === "image/png" ? null : (
              <ToolSliderRow
                label={messages.Quality}
                min={0.5}
                max={1}
                step={0.01}
                value={quality}
                formatValue={formatPercent}
                onChange={setQuality}
              />
            )}
          </IosListSection>
          <IosListSection className="px-0" header={messages["Current Frame"]}>
            <ListActionRow
              disabled={isBusy}
              label={formatMessage(messages["Save Frame at {time}"], {
                time: formatFrameTime(currentTime, ":", true),
              })}
              onClick={function save() {
                void saveCurrentFrame();
              }}
            />
          </IosListSection>
          <section aria-label={messages["Export Frames"]} className="flex flex-col gap-2">
            <Text as="h2" className="px-5 text-ios-footnote text-ios-secondary-label uppercase">
              {messages["Export Frames"]}
            </Text>
            <IosSegmentedControl
              className="mx-4"
              label={messages["Export Frames"]}
              value={mode}
              options={[
                { label: messages["By Count"], value: "count" },
                { label: messages["By Interval"], value: "interval" },
              ]}
              onChange={setMode}
            />
            <IosListSection className="px-0">
              {mode === "interval" ? (
                <ToolSliderRow
                  label={messages.Interval}
                  min={0.5}
                  max={60}
                  step={0.5}
                  value={intervalSeconds}
                  formatValue={formatSeconds}
                  onChange={setIntervalSeconds}
                />
              ) : (
                <ToolSliderRow
                  label={messages["Frame Count"]}
                  min={2}
                  max={100}
                  step={1}
                  value={frameCount}
                  formatValue={String}
                  onChange={setFrameCount}
                />
              )}
              <ListActionRow
                disabled={isBusy || exportTimestamps.length === 0}
                label={`${messages["Download ZIP"]} · ${formatMessage(messages["{count} frames"], { count: exportTimestamps.length })}`}
                onClick={function exportAll() {
                  void exportFrames();
                }}
              />
            </IosListSection>
          </section>
        </div>
        <div className="flex flex-col gap-6">
          <IosListSection className="px-0" header={messages["Thumbnail Grid"]}>
            <ToolSliderRow
              label={messages.Rows}
              min={1}
              max={12}
              step={1}
              value={rows}
              formatValue={String}
              onChange={setRows}
            />
            <ToolSliderRow
              label={messages.Columns}
              min={1}
              max={10}
              step={1}
              value={columns}
              formatValue={String}
              onChange={setColumns}
            />
            <ToolSelectRow
              label={messages.Width}
              value={gridWidth}
              options={gridWidths.map(function createOption(value) {
                return { label: `${value} px`, value };
              })}
              onChange={setGridWidth}
            />
            <IosSwitchRow
              label={messages["Show Timestamps"]}
              checked={showTimestamps}
              onCheckedChange={setShowTimestamps}
            />
            <IosSwitchRow
              label={messages["Show Details"]}
              checked={showDetails}
              onCheckedChange={setShowDetails}
            />
            <ListActionRow
              disabled={isBusy}
              label={messages["Save Grid"]}
              onClick={function save() {
                void saveGrid();
              }}
            />
          </IosListSection>
          <VideoDetailsSection fileSize={file.size} info={info} messages={messages} />
        </div>
      </div>
    </div>
  );
}
