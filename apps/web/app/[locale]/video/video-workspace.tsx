"use client";
import type * as React from "react";

import { DownloadIcon } from "@workspace/icons/download-icon";
import { FilmIcon } from "@workspace/icons/film-icon";
import { Text } from "@workspace/ui/components/text";
import { cn } from "@workspace/ui/lib/utils";
import { useEffect, useRef, useState, useTransition } from "react";

import type { OnDeviceAiLabels } from "../../../components/ios/ios-intelligence-card";
import type { ExportResolution } from "./export-size";
import type { OpenedVideo } from "./open-video";
import type {
  CaptionExportMode,
  VideoCaption,
  VideoDetails,
  VideoEditorLabels,
  VideoTrim,
  VideoWatermark,
  WatermarkLogo,
} from "./types";
import type { VideoPlayback } from "./video-playback";
import type { WaveformReply, WaveformRequest } from "./waveform-worker";

import { iosFilledButtonClassName } from "../../../components/ios/ios-button-styles";
import { IosFloatingActionBar } from "../../../components/ios/ios-floating-action-bar";
import { iosGlassClassName } from "../../../components/ios/ios-glass";
import { IosListSection } from "../../../components/ios/ios-list-section";
import { IosSkeleton } from "../../../components/ios/ios-skeleton";
import { IosSwitchRow } from "../../../components/ios/ios-switch-row";
import { consumeResult } from "../../../lib/consume-result";
import { downloadBlob } from "../../../lib/download-blob";
import { formatBytes } from "../../../lib/format-bytes";
import { createCaptionAt, formatClock } from "./captions";
import {
  estimateExportBytes,
  listExportResolutions,
  resolveExportBitrate,
  resolveExportDimensions,
} from "./export-size";
import { snapToKeyframe } from "./keyframes";
import { openVideo } from "./open-video";
import { createPlayheadStore } from "./playhead-store";
import { useVideoExport } from "./use-video-export";
import { VideoCaptionsSection } from "./video-captions-section";
import { VideoCoverSection } from "./video-cover-section";
import { VideoDetailsSection } from "./video-details-section";
import { VideoExportSizeSection } from "./video-export-size-section";
import { VideoPreview } from "./video-preview";
import { minimumClipSeconds, VideoTrimBar } from "./video-trim-bar";
import { VideoWatermarkSection } from "./video-watermark-section";

interface VideoWorkspaceProps {
  readonly aiLabels: OnDeviceAiLabels;
  readonly file: File;
  readonly labels: VideoEditorLabels;
  readonly locale: string;
  readonly onChooseAnother: () => void;
}

interface VideoCover {
  readonly blob: Blob;
  readonly time: number;
}

const thumbnailCount = 10;
const thumbnailHeight = 96;
const waveformBuckets = 600;

export function VideoWorkspace({
  aiLabels,
  file,
  labels,
  locale,
  onChooseAnother,
}: VideoWorkspaceProps): React.JSX.Element {
  const playbackRef = useRef<VideoPlayback | null>(null);
  const filmstripVideoRef = useRef<OpenedVideo | null>(null);
  const [opened, setOpened] = useState<OpenedVideo | null>(null);
  const [hasOpenError, setHasOpenError] = useState(false);
  const [selectedTrim, setTrim] = useState<VideoTrim>({ end: 0, start: 0 });
  const [keyframes, setKeyframes] = useState<readonly number[] | null>(null);
  const [playhead] = useState(createPlayheadStore);
  const [isPlaying, setIsPlaying] = useState(false);
  const [waveform, setWaveform] = useState<Float32Array | null>(null);
  const [thumbnails, setThumbnails] = useState<{ readonly time: number; readonly url: string }[]>(
    [],
  );
  const [captions, setCaptions] = useState<readonly VideoCaption[]>([]);
  const [captionLanguage, setCaptionLanguage] = useState<string | null>(null);
  const [captionMode, setCaptionMode] = useState<CaptionExportMode>("track");
  const [details, setDetails] = useState<VideoDetails>({
    description: "",
    removeLocation: true,
    title: "",
  });
  const [exactCuts, setExactCuts] = useState(false);
  const [watermark, setWatermark] = useState<VideoWatermark>({
    logo: null,
    motion: "hop",
    opacity: 0.75,
    size: "medium",
    text: "",
  });
  const [resolution, setResolution] = useState<ExportResolution>("original");
  const [cover, setCover] = useState<VideoCover | null>(null);
  const [isCapturing, startCapturing] = useTransition();
  const videoExport = useVideoExport();

  useEffect(
    function openSelectedVideo(): (() => void) | undefined {
      if (opened) return undefined;
      let isCurrent = true;
      consumeResult(openVideo(file), function showVideo(video) {
        if (!isCurrent) {
          video.dispose();
          return;
        }
        setOpened(video);
        setTrim({ end: video.info.duration, start: 0 });
        setDetails({
          description: video.info.description,
          removeLocation: true,
          title: video.info.title,
        });
      }).catch(function reportOpenError() {
        if (isCurrent) setHasOpenError(true);
      });
      return function ignoreOpening() {
        isCurrent = false;
      };
    },
    [file, opened],
  );

  useEffect(
    function readKeyframes(): (() => void) | undefined {
      if (!opened) return undefined;
      let isCurrent = true;
      consumeResult(opened.readKeyframeTimes(), function storeKeyframes(times: readonly number[]) {
        if (isCurrent) setKeyframes(times);
      }).catch(function cutAnywhere() {});
      return function stopReadingKeyframes() {
        isCurrent = false;
      };
    },
    [opened],
  );

  useEffect(
    function renderFilmstrip(): (() => void) | undefined {
      if (!opened || filmstripVideoRef.current === opened) return undefined;
      let isCurrent = true;
      const duration = opened.info.duration;
      const times = Array.from({ length: thumbnailCount }, function spreadTime(_, index) {
        return ((index + 0.5) / thumbnailCount) * duration;
      });
      async function collectThumbnails() {
        if (!opened) return;
        const collected: { readonly time: number; readonly url: string }[] = [];
        for await (const thumbnail of opened.renderThumbnails(times, thumbnailHeight)) {
          if (!isCurrent) return;
          collected.push(thumbnail);
          setThumbnails([...collected]);
        }
      }
      let waveformWorker: Worker | null = null;
      function measureWaveform() {
        if (!isCurrent || !opened) return;
        if (!opened.info.hasAudio) {
          filmstripVideoRef.current = opened;
          return;
        }
        const worker = new Worker(new URL("./waveform-worker.ts", import.meta.url), {
          type: "module",
        });
        waveformWorker = worker;
        worker.addEventListener("message", function showWaveform<
          EventType extends MessageEvent<WaveformReply>,
        >(event: Readonly<EventType>) {
          worker.terminate();
          if (!isCurrent) return;
          filmstripVideoRef.current = opened;
          setWaveform(event.data.peaks);
        });
        const request: WaveformRequest = { bucketCount: waveformBuckets, duration, file };
        worker.postMessage(request, []);
      }
      collectThumbnails()
        .catch(function keepEmptyFilmstrip() {})
        .finally(measureWaveform)
        .catch(function skipWaveform() {});
      return function stopFilmstrip() {
        isCurrent = false;
        waveformWorker?.terminate();
      };
    },
    [file, opened],
  );

  useEffect(
    function followPlayback(): (() => void) | undefined {
      if (!isPlaying) return undefined;
      let frame = 0;
      function readPlayhead() {
        const playback = playbackRef.current;
        if (!playback) return;
        if (playback.currentTime >= selectedTrim.end) {
          playback.pause();
          playback.seek(selectedTrim.end);
        }
        playhead.set(playback.currentTime);
        frame = requestAnimationFrame(readPlayhead);
      }
      frame = requestAnimationFrame(readPlayhead);
      return function stopFollowing() {
        cancelAnimationFrame(frame);
      };
    },
    [isPlaying, playhead, selectedTrim.end],
  );

  if (hasOpenError) {
    return (
      <div className="flex flex-col gap-3 pt-2">
        <Text role="alert" className="px-5 text-ios-body text-ios-red">
          {labels.openFailed}
        </Text>
        <div className="flex px-1">
          <button type="button" className={iosFilledButtonClassName} onClick={onChooseAnother}>
            {labels.chooseAnother}
          </button>
        </div>
      </div>
    );
  }

  if (!opened) {
    return (
      <div aria-busy="true" className="flex flex-col gap-3 pt-2">
        <IosSkeleton className="aspect-video w-full rounded-ios-2xl" />
        <IosSkeleton className="h-12 w-full rounded-ios-md" />
      </div>
    );
  }

  const { info } = opened;
  const canGenerateCaptions =
    info.hasAudio && typeof WebAssembly === "object" && typeof AudioDecoder === "function";
  const hasCaptionText = captions.some(function hasText(caption) {
    return caption.text.trim() !== "";
  });
  const resizeDimensions = resolveExportDimensions(info.width, info.height, resolution);
  const resize =
    resizeDimensions && resolution !== "original"
      ? { ...resizeDimensions, bitrate: resolveExportBitrate(resolution, info.frameRate) }
      : null;
  const hasWatermark = watermark.text.trim() !== "" || watermark.logo !== null;
  const snapKeyframes =
    exactCuts || resize !== null || hasWatermark || (captionMode === "burned" && hasCaptionText)
      ? null
      : keyframes;
  const trim = snapKeyframes
    ? {
        end: selectedTrim.end,
        start: snapToKeyframe(
          snapKeyframes,
          selectedTrim.start,
          selectedTrim.end - minimumClipSeconds,
        ),
      }
    : selectedTrim;
  const settingsKey = JSON.stringify({
    captionLanguage,
    captionMode,
    captions,
    coverTime: cover?.time ?? null,
    details,
    exactCuts,
    resize,
    trim,
    watermark: hasWatermark ? { ...watermark, logo: watermark.logo?.id ?? null } : null,
  });
  const exportState = videoExport.state;
  const hasCurrentExport = exportState.kind === "done" && exportState.settingsKey === settingsKey;

  function seek(time: number) {
    playbackRef.current?.seek(time);
    playhead.set(time);
  }

  function togglePlayback() {
    const playback = playbackRef.current;
    if (!playback) return;
    if (!playback.paused) {
      playback.pause();
      return;
    }
    if (playback.currentTime < trim.start || playback.currentTime >= trim.end - 0.05) {
      playback.seek(trim.start);
    }
    playback.play();
  }

  function addCaption() {
    const start = Math.min(
      Math.max(playhead.get(), trim.start),
      Math.max(trim.start, trim.end - 0.5),
    );
    setCaptions([...captions, createCaptionAt(captions, start, trim.end)]);
  }

  function useCurrentFrame() {
    if (!opened) return;
    const time = playbackRef.current?.currentTime ?? playhead.get();
    startCapturing(async function captureCover() {
      const blob = await opened.renderFrame(time);
      if (!blob) return;
      startCapturing(function showCover() {
        setCover({ blob, time });
      });
    });
  }

  function changeWatermarkLogo(logo: WatermarkLogo | null) {
    setWatermark(function applyLogo(current) {
      return { ...current, logo };
    });
  }

  function saveCover() {
    if (!cover) return;
    const stem = file.name.replace(/\.[^.]+$/u, "");
    downloadBlob(cover.blob, `${stem}-cover.jpg`);
  }

  function exportVideo() {
    const stem = file.name.replace(/\.[^.]+$/u, "");
    videoExport.startExport(
      {
        captionLanguage,
        captionMode,
        captions,
        cover: cover?.blob ?? null,
        details,
        exactCuts,
        file,
        outputName: `${stem}-edited.mp4`,
        resize,
        trim,
        watermark: hasWatermark ? { ...watermark, logo: watermark.logo?.blob ?? null } : null,
      },
      settingsKey,
    );
  }

  async function saveVideo() {
    if (exportState.kind !== "done") return;
    const exported = exportState.file;
    if ("canShare" in navigator && navigator.canShare({ files: [exported] })) {
      try {
        await navigator.share({ files: [exported] });
        return;
      } catch (error) {
        if (error instanceof DOMException && error.name === "AbortError") return;
      }
    }
    downloadBlob(exported, exported.name);
  }

  return (
    <div className="flex flex-col gap-4 pt-2">
      <IosListSection className="px-0" label={labels.title}>
        <li className="flex min-h-16 items-center gap-3 px-4 py-2.5">
          <span
            aria-hidden="true"
            className="flex size-9 shrink-0 items-center justify-center rounded-ios-md bg-ios-tint text-white [&_svg]:size-5"
          >
            <FilmIcon />
          </span>
          <span className="flex min-w-0 flex-1 flex-col gap-0.5">
            <Text
              as="span"
              numberOfLines={1}
              title={file.name}
              className="text-ios-body text-ios-label"
            >
              {file.name}
            </Text>
            <Text as="span" className="text-ios-footnote text-ios-secondary-label tabular-nums">
              {formatBytes(file.size)} · {formatClock(info.duration)}
            </Text>
          </span>
          <button
            type="button"
            disabled={exportState.kind === "exporting"}
            className="shrink-0 rounded-full px-2 py-1 text-ios-body text-ios-tint outline-none focus-visible:ring-2 focus-visible:ring-ios-tint/50 active:opacity-50 disabled:text-ios-tertiary-label"
            onClick={onChooseAnother}
          >
            {labels.chooseAnother}
          </button>
        </li>
      </IosListSection>

      <VideoPreview
        aspectRatio={info.width / info.height}
        captions={captions}
        isPlaying={isPlaying}
        labels={labels}
        onPlayingChange={setIsPlaying}
        onTogglePlayback={togglePlayback}
        opened={opened}
        playbackRef={playbackRef}
        playhead={playhead}
        trimStart={trim.start}
        watermark={hasWatermark ? watermark : null}
      />

      <div className="flex flex-col gap-2">
        <VideoTrimBar
          duration={info.duration}
          isPlaying={isPlaying}
          keyframes={snapKeyframes}
          labels={labels}
          onSeek={seek}
          onTogglePlayback={togglePlayback}
          onTrimChange={setTrim}
          playhead={playhead}
          thumbnails={thumbnails}
          trim={trim}
          waveform={waveform}
        />
        <Text className="px-1 text-center text-ios-footnote text-ios-secondary-label tabular-nums">
          {formatClock(trim.start)} – {formatClock(trim.end)} ·{" "}
          {labels.selected.replace("{duration}", formatClock(trim.end - trim.start))}
        </Text>
      </div>

      <IosListSection className="px-0" header={labels.trim} footer={labels.exactCutsFooter}>
        <IosSwitchRow checked={exactCuts} label={labels.exactCuts} onCheckedChange={setExactCuts} />
      </IosListSection>

      <VideoCaptionsSection
        aiLabels={aiLabels}
        canGenerate={canGenerateCaptions}
        captionMode={captionMode}
        captions={captions}
        file={file}
        labels={labels}
        locale={locale}
        onAddCaption={addCaption}
        onCaptionModeChange={setCaptionMode}
        onCaptionsChange={setCaptions}
        onLanguageDetected={setCaptionLanguage}
        onSeek={seek}
        playhead={playhead}
        trim={trim}
      />

      <VideoWatermarkSection
        labels={labels}
        locale={locale}
        onLogoChange={changeWatermarkLogo}
        onWatermarkChange={setWatermark}
        watermark={watermark}
      />

      <VideoCoverSection
        cover={cover}
        isCapturing={isCapturing}
        labels={labels}
        onSaveCover={saveCover}
        onUseCurrentFrame={useCurrentFrame}
      />

      <VideoDetailsSection
        details={details}
        fileSize={file.size}
        info={info}
        labels={labels}
        onDetailsChange={setDetails}
      />

      <VideoExportSizeSection
        estimatedBytes={estimateExportBytes({
          audioBitrate: info.audioBitrate,
          clipDuration: trim.end - trim.start,
          duration: info.duration,
          fileSize: file.size,
          frameRate: info.frameRate,
          hasAudio: info.hasAudio,
          resolution: resize ? resolution : "original",
        })}
        labels={labels}
        onResolutionChange={setResolution}
        resolution={resolution}
        resolutions={listExportResolutions(info.width, info.height)}
      />

      {exportState.kind === "error" ? (
        <Text role="alert" className="px-5 text-ios-footnote text-ios-red">
          {labels.exportFailed}
        </Text>
      ) : null}

      <IosFloatingActionBar className="items-center gap-3">
        {exportState.kind === "exporting" ? (
          <>
            <div
              className={cn(
                "pointer-events-auto relative flex h-12.5 w-full max-w-xs items-center justify-center overflow-hidden rounded-full",
                iosGlassClassName,
              )}
            >
              <progress
                className="sr-only"
                aria-label={labels.export}
                max={100}
                value={Math.round(exportState.progress * 100)}
              />
              <span
                aria-hidden="true"
                className="absolute inset-y-0 left-0 bg-ios-tint/25 transition-[width] duration-300 motion-reduce:transition-none"
                style={{ width: `${exportState.progress * 100}%` }}
              />
              <Text
                as="span"
                className="relative text-ios-body font-semibold text-ios-label tabular-nums"
              >
                {labels.exporting.replace(
                  "{percent}",
                  `${Math.round(exportState.progress * 100)}%`,
                )}
              </Text>
            </div>
            <button
              type="button"
              className={cn(
                "pointer-events-auto flex h-12.5 shrink-0 items-center rounded-full px-5 text-ios-body font-semibold text-ios-red outline-none focus-visible:ring-2 focus-visible:ring-ios-tint/60 active:scale-[0.97]",
                iosGlassClassName,
              )}
              onClick={videoExport.cancelExport}
            >
              {labels.cancel}
            </button>
          </>
        ) : hasCurrentExport ? (
          <button
            type="button"
            className={cn(iosFilledButtonClassName, "pointer-events-auto w-full max-w-sm")}
            onClick={function save() {
              void saveVideo();
            }}
          >
            <DownloadIcon strokeWidth={2.4} />
            {labels.saveVideo}
          </button>
        ) : (
          <button
            type="button"
            className={cn(iosFilledButtonClassName, "pointer-events-auto w-full max-w-sm")}
            onClick={exportVideo}
          >
            {labels.export}
          </button>
        )}
      </IosFloatingActionBar>
    </div>
  );
}
