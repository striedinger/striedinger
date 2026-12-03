"use client";

import { FilmIcon } from "@workspace/icons/film-icon";
import { Image } from "@workspace/ui/components/image";
import { Text } from "@workspace/ui/components/text";
import { useEffect, useRef, useState } from "react";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { VideoInfo } from "../shared/read-video-info";
import type { TimeRange } from "../shared/time-range-scrubber";
import type { VideoToGifMessageKey } from "./video-to-gif-messages";
import type { GifReply, GifRequest } from "./video-to-gif-worker";

import { IosListSection } from "../../../../../../components/ios/ios-list-section";
import { IosSwitchRow } from "../../../../../../components/ios/ios-switch-row";
import { IosValueRow } from "../../../../../../components/ios/ios-value-row";
import { ToolFilePicker } from "../../../../../../components/tools/tool-file-picker";
import { formatMessage } from "../../../../../../components/tools/tool-messages";
import { ToolSelectRow } from "../../../../../../components/tools/tool-select-row";
import { ToolSliderRow } from "../../../../../../components/tools/tool-slider-row";
import { downloadBlob } from "../../../../../../lib/download-blob";
import { formatBytes } from "../../../../../../lib/format-bytes";
import { getBaseName } from "../../../../../../lib/tools/file-names";
import { FloatingActionButton } from "../shared/floating-action-button";
import { formatTime } from "../shared/format-time";
import { ListActionRow } from "../shared/list-action-row";
import { MediaFileHeader } from "../shared/media-file-header";
import { readVideoInfo } from "../shared/read-video-info";
import { TrimPlaybackBar } from "../shared/trim-playback-bar";
import { estimateGifSize, gifHeightFor, planGifFrames } from "./gif-plan";

interface VideoToGifProps {
  messages: ToolMessages<VideoToGifMessageKey>;
}

interface OpenedVideo {
  file: File;
  info: VideoInfo;
  url: string;
}

interface CreatedGif {
  blob: Blob;
  url: string;
}

const acceptedFiles = "video/*,.mkv,.mov,.webm";
const widthOptions = ["240", "320", "480", "640", "800"] as const;
const speedOptions = ["0.5", "0.75", "1", "1.5", "2", "3", "4"] as const;
const sizeLimits = ["none", "2", "5", "10", "25"] as const;
const defaultClipLength = 5;

function formatFrameRate(value: number) {
  return `${value} fps`;
}

export function VideoToGif({ messages }: VideoToGifProps) {
  const [opened, setOpened] = useState<OpenedVideo | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [trim, setTrim] = useState<TimeRange>({ end: 0, start: 0 });
  const [playhead, setPlayhead] = useState<number | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [frameRate, setFrameRate] = useState(12);
  const [width, setWidth] = useState<(typeof widthOptions)[number]>("480");
  const [speed, setSpeed] = useState<(typeof speedOptions)[number]>("1");
  const [loop, setLoop] = useState(true);
  const [dither, setDither] = useState(true);
  const [sizeLimit, setSizeLimit] = useState<(typeof sizeLimits)[number]>("10");
  const [progress, setProgress] = useState<number | null>(null);
  const [created, setCreated] = useState<CreatedGif | null>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const workerRef = useRef<Worker | null>(null);
  const urlsRef = useRef<string[]>([]);
  const requestIdRef = useRef(0);
  const openRequestRef = useRef(0);

  useEffect(function releaseWhenHidden() {
    return function release() {
      workerRef.current?.terminate();
      workerRef.current = null;
      setProgress(null);
      for (const url of urlsRef.current) URL.revokeObjectURL(url);
      urlsRef.current = [];
    };
  }, []);

  function trackUrl(blob: Blob) {
    const url = URL.createObjectURL(blob);
    urlsRef.current.push(url);
    return url;
  }

  function releaseUrl(url: string | undefined) {
    if (!url) return;
    URL.revokeObjectURL(url);
    urlsRef.current = urlsRef.current.filter(function keepOther(other) {
      return other !== url;
    });
  }

  async function openFile(files: File[]) {
    const [file] = files;
    if (!file) return;
    setError(null);
    workerRef.current?.terminate();
    workerRef.current = null;
    requestIdRef.current += 1;
    openRequestRef.current += 1;
    const request = openRequestRef.current;
    setProgress(null);
    try {
      const info = await readVideoInfo(file);
      if (request !== openRequestRef.current) return;
      releaseUrl(opened?.url);
      releaseUrl(created?.url);
      setCreated(null);
      setOpened({ file, info, url: trackUrl(file) });
      setTrim({ end: Math.min(info.duration, defaultClipLength), start: 0 });
      setPlayhead(null);
    } catch {
      setError(messages["This video could not be opened."]);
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
            description: messages["Turn a short clip from a video into an animated GIF."],
            drop: messages["Drop a video to open it"],
            note: messages["Your files stay on this device."],
            title: messages["Make a GIF"],
          }}
          onFiles={function open(files) {
            void openFile(files);
          }}
        />
        {error ? (
          <Text role="alert" className="px-5 text-center text-ios-footnote text-ios-red">
            {error}
          </Text>
        ) : null}
      </div>
    );
  }

  const { file, info } = opened;
  const gifWidth = Math.min(Number(width), info.displayWidth);
  const gifHeight = gifHeightFor(gifWidth, info.displayWidth, info.displayHeight);
  const speedValue = Number(speed);
  const plan = planGifFrames({ end: trim.end, frameRate, speed: speedValue, start: trim.start });
  const estimatedSize = estimateGifSize(gifWidth, gifHeight, plan.timestamps.length, dither);
  const isCreating = progress !== null;

  function togglePlayback() {
    const video = videoRef.current;
    if (!video) return;
    if (video.paused) {
      if (video.currentTime < trim.start || video.currentTime >= trim.end - 0.05) {
        video.currentTime = trim.start;
      }
      video.playbackRate = speedValue;
      void video.play();
    } else {
      video.pause();
    }
  }

  function createGif() {
    if (isCreating) return;
    releaseUrl(created?.url);
    setCreated(null);
    setError(null);
    setProgress(0);
    requestIdRef.current += 1;
    const id = requestIdRef.current;
    workerRef.current ??= new Worker(new URL("./video-to-gif-worker.ts", import.meta.url), {
      type: "module",
    });
    const worker = workerRef.current;
    function handleReply(event: MessageEvent<GifReply>) {
      const message = event.data;
      if (message.id !== id) return;
      if (message.kind === "progress") {
        setProgress(message.done / message.total);
        return;
      }
      worker.removeEventListener("message", handleReply);
      setProgress(null);
      if (message.kind === "done") setCreated({ blob: message.blob, url: trackUrl(message.blob) });
      else if (message.kind === "too-large") {
        setError(
          messages[
            "The GIF passed the size limit. Shorten the clip, lower the frame rate, or make it narrower."
          ],
        );
      } else setError(messages["Something went wrong. Try again."]);
    }
    worker.addEventListener("message", handleReply);
    const request: GifRequest = {
      dither,
      file,
      frameRate,
      height: gifHeight,
      id,
      loop,
      maximumBytes: sizeLimit === "none" ? null : Number(sizeLimit) * 1_000_000,
      speed: speedValue,
      trim,
      width: gifWidth,
    };
    worker.postMessage(request);
  }

  function cancel() {
    workerRef.current?.terminate();
    workerRef.current = null;
    requestIdRef.current += 1;
    setProgress(null);
  }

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
      <video
        ref={videoRef}
        aria-label={messages["Video preview"]}
        src={opened.url}
        muted
        playsInline
        preload="auto"
        className="mx-4 max-h-[50vh] rounded-ios-xl bg-black shadow-ios-raised"
        onPlay={function markPlaying() {
          setIsPlaying(true);
        }}
        onPause={function markPaused() {
          setIsPlaying(false);
        }}
        onTimeUpdate={function followPlayhead(event) {
          const time = event.currentTarget.currentTime;
          setPlayhead(time);
          if (time >= trim.end) {
            if (loop) event.currentTarget.currentTime = trim.start;
            else event.currentTarget.pause();
          }
        }}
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
      <IosListSection
        className="px-0"
        footer={messages["Dithering smooths gradients with fine noise but makes the file larger."]}
      >
        <ToolSliderRow
          label={messages["Frame Rate"]}
          min={5}
          max={30}
          step={1}
          value={frameRate}
          formatValue={formatFrameRate}
          onChange={setFrameRate}
        />
        <ToolSelectRow
          label={messages.Width}
          value={width}
          options={widthOptions.map(function createOption(value) {
            return { label: `${value} px`, value };
          })}
          onChange={setWidth}
        />
        <ToolSelectRow
          label={messages.Speed}
          value={speed}
          options={speedOptions.map(function createOption(value) {
            return { label: `${value}×`, value };
          })}
          onChange={setSpeed}
        />
        <IosSwitchRow label={messages["Loop Forever"]} checked={loop} onCheckedChange={setLoop} />
        <IosSwitchRow label={messages.Dithering} checked={dither} onCheckedChange={setDither} />
      </IosListSection>
      <IosListSection className="px-0">
        <ToolSelectRow
          label={messages["Size Limit"]}
          value={sizeLimit}
          options={sizeLimits.map(function createOption(value) {
            return { label: value === "none" ? messages.None : `${value} MB`, value };
          })}
          onChange={setSizeLimit}
        />
        <IosValueRow
          label={messages["Estimated Size"]}
          value={`≈ ${formatBytes(estimatedSize)} · ${gifWidth}×${gifHeight} · ${formatMessage(messages["{count} frames"], { count: plan.timestamps.length })}`}
        />
      </IosListSection>
      {error ? (
        <Text role="alert" className="px-5 text-ios-footnote text-ios-red">
          {error}
        </Text>
      ) : null}
      {created ? (
        <section
          aria-label={messages["GIF preview"]}
          aria-live="polite"
          className="flex flex-col gap-4"
        >
          <div className="mx-4 flex justify-center rounded-ios-xl bg-ios-grouped-cell p-4">
            <Image
              src={created.url}
              alt={messages["GIF preview"]}
              className="max-w-full rounded-ios-lg"
              imageClassName="h-auto max-w-full"
              width={gifWidth}
              height={gifHeight}
            />
          </div>
          <IosListSection className="px-0">
            <IosValueRow label={messages.Size} value={formatBytes(created.blob.size)} />
            <ListActionRow
              label={messages.Download}
              onClick={function downloadGif() {
                downloadBlob(created.blob, `${getBaseName(file.name)}.gif`);
              }}
            />
          </IosListSection>
        </section>
      ) : null}
      <FloatingActionButton
        label={
          isCreating
            ? formatMessage(messages["Creating… {percent}%"], {
                percent: Math.round(progress * 100),
              })
            : messages["Create GIF"]
        }
        disabled={isCreating || plan.timestamps.length === 0}
        onClick={createGif}
        secondary={isCreating ? { label: messages.Cancel, onClick: cancel } : undefined}
      />
    </div>
  );
}
