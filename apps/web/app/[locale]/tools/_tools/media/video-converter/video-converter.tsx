"use client";
import type * as React from "react";

import { FilmIcon } from "@workspace/icons/film-icon";
import { Text } from "@workspace/ui/components/text";
import { useEffect, useRef, useState } from "react";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { VideoInfo } from "../shared/read-video-info";
import type { TimeRange } from "../shared/time-range-scrubber";
import type { QualityPreset, VideoCodecChoice } from "./estimate-video-size";
import type { VideoConverterMessageKey } from "./video-converter-messages";
import type { ConvertCommand, ConvertReply } from "./video-converter-worker";
import type { CropAspect, ResizeOption, Rotation } from "./video-geometry";

import { IosListSection } from "../../../../../../components/ios/ios-list-section";
import { IosSegmentedControl } from "../../../../../../components/ios/ios-segmented-control";
import { IosSwitchRow } from "../../../../../../components/ios/ios-switch-row";
import { IosValueRow } from "../../../../../../components/ios/ios-value-row";
import { ToolFilePicker } from "../../../../../../components/tools/tool-file-picker";
import { formatMessage } from "../../../../../../components/tools/tool-messages";
import { ToolNumberRow } from "../../../../../../components/tools/tool-number-row";
import { ToolSelectRow } from "../../../../../../components/tools/tool-select-row";
import { ToolSliderRow } from "../../../../../../components/tools/tool-slider-row";
import { formatBytes } from "../../../../../../lib/format-bytes";
import { getBaseName } from "../../../../../../lib/tools/file-names";
import { hasText, isOneOf } from "../../../../../../lib/values";
import { FloatingActionButton } from "../shared/floating-action-button";
import { formatTime } from "../shared/format-time";
import { MediaFileHeader } from "../shared/media-file-header";
import { readVideoInfo } from "../shared/read-video-info";
import { TrimPlaybackBar } from "../shared/trim-playback-bar";
import { usePreviewCaptions } from "../shared/use-preview-captions";
import { ConversionResult } from "./conversion-result";
import {
  audioBitrate,
  bitrateForTargetSize,
  estimateFileSize,
  estimateVideoBitrate,
  qualityPresets,
} from "./estimate-video-size";
import {
  computeCrop,
  computeOutputSize,
  cropAspects,
  resizeOptions,
  rotateSize,
  rotations,
} from "./video-geometry";
import { VideoTransformPreview } from "./video-transform-preview";

interface VideoConverterProps {
  readonly messages: ToolMessages<VideoConverterMessageKey>;
}

interface OpenedVideo {
  readonly file: File;
  readonly info: VideoInfo;
}

interface Converted {
  readonly audioDropped: boolean;
  readonly blob: Blob;
}

type Container = "mp4" | "webm";

const acceptedFiles = "video/*,.mkv,.mov,.webm";
const containerCodecs = {
  mp4: ["avc", "hevc"],
  webm: ["vp9", "vp8", "av1"],
} as const satisfies Record<Container, readonly VideoCodecChoice[]>;
const codecNames: Readonly<Record<VideoCodecChoice, string>> = {
  av1: "AV1",
  avc: "H.264 (AVC)",
  hevc: "H.265 (HEVC)",
  vp8: "VP8",
  vp9: "VP9",
};
const speedOptions = ["0.25", "0.5", "0.75", "1", "1.25", "1.5", "2", "3", "4"] as const;
const presetLabelKeys = {
  balanced: "Balanced",
  high: "High Quality",
  small: "Smaller File",
  target: "Target Size",
} as const satisfies Record<QualityPreset, VideoConverterMessageKey>;
const maximumStretchedSamples = 60_000_000;

function formatPercent(value: number) {
  return `${Math.round(value * 100)}%`;
}

function formatMegabytes(value: number) {
  return `${value} MB`;
}

export function VideoConverter({ messages }: VideoConverterProps): React.JSX.Element {
  const [opened, setOpened] = useState<OpenedVideo | null>(null);
  const {
    attach: attachCaptions,
    picker: captionPicker,
    file: captionFile,
  } = usePreviewCaptions(opened?.file, messages["Video preview"], true);
  const [error, setError] = useState<string | null>(null);
  const [encodableCodecs, setEncodableCodecs] = useState<VideoCodecChoice[] | null>(null);
  const [trim, setTrim] = useState<TimeRange>({ end: 0, start: 0 });
  const [playhead, setPlayhead] = useState<number | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [aspect, setAspect] = useState<CropAspect>("original");
  const [customAspect, setCustomAspect] = useState({ height: 3, width: 4 });
  const [position, setPosition] = useState({ x: 0.5, y: 0.5 });
  const [rotation, setRotation] = useState<Rotation>(0);
  const [flip, setFlip] = useState(false);
  const [resize, setResize] = useState<ResizeOption>("original");
  const [scale, setScale] = useState(0.5);
  const [container, setContainer] = useState<Container>("mp4");
  const [codec, setCodec] = useState<VideoCodecChoice>("avc");
  const [preset, setPreset] = useState<QualityPreset>("balanced");
  const [targetMegabytes, setTargetMegabytes] = useState(25);
  const [mute, setMute] = useState(false);
  const [speed, setSpeed] = useState<(typeof speedOptions)[number]>("1");
  const { progress, setProgress, workerRef, stopConversion } = useVideoConversion();
  const [converted, setConverted] = useState<Converted | null>(null);
  const videoRef = usePreviewVideo(opened?.file);
  const openRequestRef = useRef(0);
  async function openFile(files: readonly File[]) {
    const [file] = files;
    if (!file) return;
    openRequestRef.current += 1;
    const request = openRequestRef.current;
    setError(null);
    stopConversion();
    setConverted(null);
    try {
      const info = await readVideoInfo(file);
      if (request !== openRequestRef.current) return;

      setOpened({ file, info });
      setEncodableCodecs(null);
      setTrim({ end: info.duration, start: 0 });
      setPlayhead(null);
      setIsPlaying(false);
      const codecs = await getVideoCodecs(info);
      if (request !== openRequestRef.current) return;
      setEncodableCodecs(codecs.encodable);
      setContainer(codecs.container);
      setCodec(codecs.codec);
    } catch {
      if (request === openRequestRef.current) setError(messages["This video could not be opened."]);
    }
  }

  if (!opened) {
    return (
      <div className="flex flex-col gap-4">
        <ToolFilePicker
          accept={acceptedFiles}
          icon={<FilmIcon />}
          labels={{
            choose: messages["Choose Video"],
            description: messages["Crop, resize, rotate, compress, mute, or change its speed."],
            drop: messages["Drop a video to open it"],
            note: messages["Your files stay on this device."],
            title: messages["Convert a video"],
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
  const upright = rotateSize({ height: info.displayHeight, width: info.displayWidth }, rotation);
  const crop = computeCrop(upright, aspect, customAspect, position.x, position.y);
  const outputSize = computeOutputSize(crop ?? upright, resize, scale);
  const speedValue = Number(speed);
  const clipLength = Math.max(0, trim.end - trim.start);
  const outputDuration = clipLength / speedValue;
  const hasAudio = info.audioCodec !== null;
  const keepsAudio = hasAudio && !mute;
  const stretchTooLong =
    speedValue !== 1 &&
    clipLength * (info.audioSampleRate ?? 48_000) * Math.min(2, info.audioChannels ?? 2) >
      maximumStretchedSamples;
  const frameRate = Math.min(60, (info.frameRate ?? 30) * speedValue);
  const videoBitrate =
    preset === "target"
      ? bitrateForTargetSize(targetMegabytes * 1_000_000, outputDuration, keepsAudio)
      : estimateVideoBitrate(preset, codec, outputSize.width, outputSize.height, frameRate);
  const estimatedSize = estimateFileSize(
    videoBitrate,
    outputDuration,
    keepsAudio && !stretchTooLong,
  );
  const availableCodecs = containerCodecs[container].filter(function isEncodable(candidate) {
    return encodableCodecs?.includes(candidate) ?? false;
  });
  const isConverting = progress !== null;
  const canConvert = availableCodecs.includes(codec) && clipLength > 0 && !isConverting;

  function togglePlayback() {
    const video = videoRef.current;
    if (!video) return;
    if (video.paused) {
      if (video.currentTime < trim.start || video.currentTime >= trim.end - 0.05) {
        video.currentTime = trim.start;
      }
      void video.play();
    } else {
      video.pause();
    }
  }

  function startConversion() {
    if (!canConvert) return;
    setConverted(null);
    setError(null);
    setProgress(0);
    workerRef.current ??= new Worker(new URL("./video-converter-worker.ts", import.meta.url), {
      type: "module",
    });
    const worker = workerRef.current;
    function handleReply<EventType extends MessageEvent<ConvertReply>>(event: Readonly<EventType>) {
      const message = event.data;
      if (message.kind === "progress") {
        setProgress(message.progress);
        return;
      }
      worker.removeEventListener("message", handleReply);
      setProgress(null);
      if (message.kind === "done") {
        setConverted({ audioDropped: message.audioDropped, blob: message.blob });
      } else if (message.kind === "error") {
        setError(messages["Something went wrong. Try again."]);
      }
    }
    worker.addEventListener("message", handleReply);
    const command: ConvertCommand = {
      container,
      crop,
      file,
      flip,
      height: outputSize.height,
      kind: "convert",
      mute,
      quality: preset === "target" ? "balanced" : preset,
      rotation,
      speed: speedValue,
      trim,
      videoBitrate: preset === "target" ? videoBitrate : null,
      videoCodec: codec,
      width: outputSize.width,
    };
    worker.postMessage(command, []);
  }

  const audioNote = keepsAudio
    ? speedValue === 1
      ? null
      : stretchTooLong
        ? messages["Audio is removed at this speed because the clip is too long to stretch."]
        : messages["Audio is time-stretched, so its pitch stays the same."]
    : hasAudio
      ? null
      : messages["This video has no audio."];

  return (
    <div className="flex flex-col gap-6 pb-24">
      <MediaFileHeader
        accept={acceptedFiles}
        chooseLabel={messages["Choose Another"]}
        file={file}
        detail={`${formatTime(info.duration)} · ${info.displayWidth}×${info.displayHeight}`}
        onFiles={function open(files) {
          void openFile(files);
        }}
      />
      {encodableCodecs?.length === 0 ? (
        <Text role="alert" className="px-5 text-ios-footnote text-ios-red">
          {
            messages[
              "This browser can’t encode video. Try a recent version of Chrome, Edge, or Safari."
            ]
          }
        </Text>
      ) : null}

      <video
        ref={videoRef}

        playsInline
        preload="auto"
        className="hidden"
        onPlay={function markPlaying() {
          setIsPlaying(true);
        }}
        onPause={function markPaused() {
          setIsPlaying(false);
        }}
        onTimeUpdate={function followPlayhead<
          EventType extends React.SyntheticEvent<HTMLVideoElement>,
        >(event: Readonly<EventType>) {
          const time = event.currentTarget.currentTime;
          setPlayhead(time);
          if (time >= trim.end) event.currentTarget.pause();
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
      <VideoTransformPreview
        crop={crop}
        flip={flip}
        label={messages["Video preview"]}
        rotation={rotation}
        upright={upright}
        videoRef={videoRef}
      />
      <TrimPlaybackBar
        duration={info.duration}
        isPlaying={isPlaying}
        playhead={playhead}
        range={trim}
        labels={{
          end: messages.End,
          pause: messages.Pause,
          play: messages.Play,
          start: messages.Start,
          trim: messages.Trim,
        }}
        onChange={setTrim}
        onTogglePlayback={togglePlayback}
        onSeek={function seek(time) {
          if (videoRef.current) videoRef.current.currentTime = time;
          setPlayhead(time);
        }}
      />
      <div className="grid gap-6 lg:grid-cols-2">
        <div className="flex flex-col gap-6">
          <IosListSection className="px-0" header={messages.Crop}>
            <ToolSelectRow
              label={messages["Aspect Ratio"]}
              value={aspect}
              options={cropAspects.map(function createOption(value) {
                return {
                  label:
                    value === "original"
                      ? messages.Original
                      : value === "custom"
                        ? messages.Custom
                        : value,
                  value,
                };
              })}
              onChange={setAspect}
            />
            {aspect === "custom" ? (
              <>
                <ToolNumberRow
                  label={messages.Width}
                  min={1}
                  max={100}
                  value={customAspect.width}
                  onChange={function setWidth(width: number) {
                    setCustomAspect({ height: customAspect.height, width });
                  }}
                />
                <ToolNumberRow
                  label={messages.Height}
                  min={1}
                  max={100}
                  value={customAspect.height}
                  onChange={function setHeight(height: number) {
                    setCustomAspect({ height, width: customAspect.width });
                  }}
                />
              </>
            ) : null}
            {crop && crop.width < upright.width ? (
              <ToolSliderRow
                label={messages["Horizontal Position"]}
                min={0}
                max={1}
                step={0.01}
                value={position.x}
                formatValue={formatPercent}
                onChange={function setX(x: number) {
                  setPosition({ x, y: position.y });
                }}
              />
            ) : null}
            {crop && crop.height < upright.height ? (
              <ToolSliderRow
                label={messages["Vertical Position"]}
                min={0}
                max={1}
                step={0.01}
                value={position.y}
                formatValue={formatPercent}
                onChange={function setY(y: number) {
                  setPosition({ x: position.x, y });
                }}
              />
            ) : null}
          </IosListSection>
          <section aria-label={messages.Rotate} className="flex flex-col gap-2">
            <Text as="h2" className="px-5 text-ios-footnote text-ios-secondary-label uppercase">
              {messages.Rotate}
            </Text>
            <IosSegmentedControl
              className="mx-4"
              label={messages.Rotate}
              value={String(rotation)}
              options={rotations.map(function createOption(value) {
                return { label: `${value}°`, value: String(value) };
              })}
              onChange={function changeRotation(value: string) {
                const selected = Number(value);
                if (isOneOf([0, 90, 180, 270] as const, selected)) setRotation(selected);
              }}
            />
          </section>
          <IosListSection className="px-0">
            <IosSwitchRow
              label={messages["Flip Horizontally"]}
              checked={flip}
              onCheckedChange={setFlip}
            />
            <ToolSelectRow
              label={messages.Resize}
              value={resize}
              options={resizeOptions.map(function createOption(value) {
                return {
                  label:
                    value === "original"
                      ? messages.Original
                      : value === "scale"
                        ? messages.Scale
                        : `${value}p`,
                  value,
                };
              })}
              onChange={setResize}
            />
            {resize === "scale" ? (
              <ToolSliderRow
                label={messages.Scale}
                min={0.1}
                max={1}
                step={0.05}
                value={scale}
                formatValue={formatPercent}
                onChange={setScale}
              />
            ) : null}
            <IosValueRow
              label={messages["Output Size"]}
              value={`${outputSize.width}×${outputSize.height}`}
            />
          </IosListSection>
        </div>
        <div className="flex flex-col gap-6">
          <IosListSection className="px-0" header={messages.Format}>
            <ToolSelectRow
              label={messages.Format}
              value={container}
              options={(["mp4", "webm"] as const).map(function createOption(value) {
                return { label: value.toUpperCase(), value };
              })}
              onChange={function changeContainer(value: Container) {
                setContainer(value);
                const firstCodec = containerCodecs[value].find(function isEncodable(candidate) {
                  return encodableCodecs?.includes(candidate) ?? false;
                });
                if (firstCodec) setCodec(firstCodec);
              }}
            />
            {availableCodecs.length > 0 ? (
              <ToolSelectRow
                label={messages["Video Codec"]}
                value={codec}
                options={availableCodecs.map(function createOption(value) {
                  return { label: codecNames[value], value };
                })}
                onChange={setCodec}
              />
            ) : null}
          </IosListSection>
          <IosListSection className="px-0" header={messages.Compression}>
            <ToolSelectRow
              label={messages.Compression}
              value={preset}
              options={qualityPresets.map(function createOption(value) {
                return { label: messages[presetLabelKeys[value]], value };
              })}
              onChange={setPreset}
            />
            {preset === "target" ? (
              <ToolSliderRow
                label={messages["Target Size"]}
                min={1}
                max={500}
                step={1}
                value={targetMegabytes}
                formatValue={formatMegabytes}
                onChange={setTargetMegabytes}
              />
            ) : null}
            <IosValueRow
              label={messages["Estimated Size"]}
              value={`≈ ${formatBytes(estimatedSize)} · ${Math.round((videoBitrate + (keepsAudio ? audioBitrate : 0)) / 1000)} kbps`}
            />
          </IosListSection>
          <IosListSection className="px-0" header={messages.Audio} footer={audioNote ?? undefined}>
            <ToolSelectRow
              label={messages.Speed}
              value={speed}
              options={speedOptions.map(function createOption(value) {
                return { label: `${value}×`, value };
              })}
              onChange={setSpeed}
            />
            {hasAudio ? (
              <IosSwitchRow label={messages.Mute} checked={mute} onCheckedChange={setMute} />
            ) : null}
          </IosListSection>
        </div>
      </div>
      {isConverting ? (
        <div className="mx-4 h-1.5 overflow-hidden rounded-full bg-ios-fill">
          <progress
            className="sr-only"
            aria-label={messages.Convert}
            max={100}
            value={Math.round(progress * 100)}
          />
          <div
            className="h-full origin-left rounded-full bg-ios-tint transition-transform"
            style={{ transform: `scaleX(${progress})` }}
          />
        </div>
      ) : null}
      {hasText(error) ? (
        <Text role="alert" className="px-5 text-ios-footnote text-ios-red">
          {error}
        </Text>
      ) : null}
      {converted ? (
        <ConversionResult
          blob={converted.blob}
          fileName={`${getBaseName(file.name)}-converted.${container}`}
          originalSize={file.size}
          labels={{
            after: messages.After,
            before: messages.Before,
            download: messages.Download,
            larger: messages["{percent}% larger"],
            note: converted.audioDropped
              ? messages["The audio was left out because this browser can’t encode it."]
              : null,
            preview: messages["Converted video"],
            smaller: messages["{percent}% smaller"],
          }}
        />
      ) : null}
      <FloatingActionButton
        label={
          isConverting
            ? formatMessage(messages["Converting… {percent}%"], {
                percent: Math.round(progress * 100),
              })
            : messages.Convert
        }
        disabled={!canConvert}
        onClick={startConversion}
        secondary={
          isConverting
            ? {
                label: messages.Cancel,
                onClick: function cancelConversion() {
                  workerRef.current?.postMessage({ kind: "cancel" } satisfies ConvertCommand);
                },
              }
            : undefined
        }
      />
    </div>
  );
}

async function getVideoCodecs(info: VideoInfo) {
  const { getEncodableVideoCodecs } = await import("mediabunny");
  const candidates: VideoCodecChoice[] = ["avc", "hevc", "vp9", "vp8", "av1"];
  const available = await getEncodableVideoCodecs(candidates, {
    height: info.displayHeight,
    width: info.displayWidth,
  }).catch(function noCodecs(): VideoCodecChoice[] {
    return [];
  });
  const encodable = candidates.filter(function isSupported(candidate) {
    return available.includes(candidate);
  });
  const nextContainer = encodable.includes("avc") || encodable.includes("hevc") ? "mp4" : "webm";

  const codec =
    containerCodecs[nextContainer].find(function isEncodable(candidate) {
      return encodable.includes(candidate);
    }) ?? "avc";
  return { container: nextContainer, codec, encodable } as const;
}

function useVideoConversion() {
  const [progress, setProgress] = useState<number | null>(null);
  const workerRef = useRef<Worker | null>(null);

  useEffect(function stopConversionWhenHidden() {
    return function endConversionOnHide() {
      workerRef.current?.terminate();
      workerRef.current = null;
      setProgress(null);
    };
  }, []);

  function stopConversion() {
    workerRef.current?.terminate();
    workerRef.current = null;
    setProgress(null);
  }

  return { progress, setProgress, workerRef, stopConversion };
}

function usePreviewVideo(file: File | undefined) {
  const videoRef = useRef<HTMLVideoElement>(null);

  useEffect(
    function loadPreview(): (() => void) | undefined {
      const video = videoRef.current;
      if (!video || !file) return undefined;
      const url = URL.createObjectURL(file);
      video.src = url;
      return function releasePreview() {
        video.removeAttribute("src");
        video.load();
        URL.revokeObjectURL(url);
      };
    },
    [file],
  );
  return videoRef;
}
