"use client";
import type * as React from "react";
import type { RefObject } from "react";

import { PauseFillIcon } from "@workspace/icons/pause-fill-icon";
import { PlayFillIcon } from "@workspace/icons/play-fill-icon";
import { cn } from "@workspace/ui/lib/utils";

import type { OpenedVideo } from "./open-video";
import type { PlayheadStore } from "./playhead-store";
import type { VideoCaption, VideoWatermark } from "./types";
import type { VideoPlayback } from "./video-playback";

import { iosGlassClassName } from "../../../components/ios/ios-glass";
import { VideoCaptionOverlay } from "./video-caption-overlay";
import { VideoWatermarkOverlay } from "./video-watermark-overlay";

interface VideoPreviewProps {
  readonly aspectRatio: number;
  readonly captions: readonly VideoCaption[];
  readonly isPlaying: boolean;
  readonly labels: { readonly pause: string; readonly play: string };
  readonly onPlayingChange: (isPlaying: boolean) => void;
  readonly onTogglePlayback: () => void;
  readonly opened: OpenedVideo;
  readonly playbackRef: RefObject<VideoPlayback | null>;
  readonly playhead: PlayheadStore;
  readonly trimStart: number;
  readonly watermark: VideoWatermark | null;
}

export function VideoPreview<Props extends VideoPreviewProps>({
  aspectRatio,
  captions,
  isPlaying,
  labels,
  onPlayingChange,
  onTogglePlayback,
  opened,
  playbackRef,
  playhead,
  trimStart,
  watermark,
}: Readonly<Props>): React.JSX.Element {
  return (
    <div
      className="relative mx-auto flex max-h-[min(60dvh,36rem)] w-full items-center justify-center overflow-hidden rounded-ios-2xl bg-black"
      style={{ aspectRatio, containerType: "size" }}
    >
      <canvas
        ref={function attachPlayback<CanvasType extends HTMLCanvasElement>(
          canvas: Readonly<CanvasType> | null,
        ): (() => void) | undefined {
          if (!canvas) return undefined;
          const playback = opened.createPlayback(canvas, function reportPaused(paused) {
            onPlayingChange(!paused);
          });
          playbackRef.current = playback;
          return function releasePlayback() {
            playbackRef.current = null;
            playback.dispose();
            onPlayingChange(false);
          };
        }}
        aria-hidden="true"
        className="absolute inset-0 size-full object-contain"
        onClick={onTogglePlayback}
      />
      {watermark ? (
        <VideoWatermarkOverlay playhead={playhead} trimStart={trimStart} watermark={watermark} />
      ) : null}
      <VideoCaptionOverlay captions={captions} playhead={playhead} />
      <button
        type="button"
        aria-label={isPlaying ? labels.pause : labels.play}
        className={cn(
          "absolute flex size-16 items-center justify-center rounded-full text-white transition-opacity duration-200 outline-none focus-visible:ring-2 focus-visible:ring-white/70 motion-reduce:transition-none [&_svg]:size-7",
          iosGlassClassName,
          isPlaying ? "pointer-events-none opacity-0 focus-visible:opacity-100" : "opacity-100",
        )}
        onClick={onTogglePlayback}
      >
        {isPlaying ? <PauseFillIcon /> : <PlayFillIcon className="translate-x-0.5" />}
      </button>
    </div>
  );
}
