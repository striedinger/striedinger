"use client";
import type * as React from "react";
import type { KeyboardEvent, PointerEvent } from "react";

import { ChevronLeftIcon } from "@workspace/icons/chevron-left-icon";
import { ChevronRightIcon } from "@workspace/icons/chevron-right-icon";
import { PauseFillIcon } from "@workspace/icons/pause-fill-icon";
import { PlayFillIcon } from "@workspace/icons/play-fill-icon";
import { cn } from "@workspace/ui/lib/utils";
import { useRef } from "react";

import type { PlayheadStore } from "./playhead-store";
import type { VideoTrim } from "./types";

import { iosGlassClassName } from "../../../components/ios/ios-glass";
import { formatClock } from "./captions";
import { snapToKeyframe, stepKeyframe } from "./keyframes";
import { VideoTrimPlayhead } from "./video-trim-playhead";
import { VideoWaveform } from "./video-waveform";

interface VideoTrimBarProps {
  readonly duration: number;
  readonly isPlaying: boolean;
  readonly keyframes: readonly number[] | null;
  readonly labels: {
    readonly pause: string;
    readonly play: string;
    readonly playhead: string;
    readonly trimEnd: string;
    readonly trimStart: string;
  };
  readonly onSeek: (time: number) => void;
  readonly onTogglePlayback: () => void;
  readonly onTrimChange: (trim: VideoTrim) => void;
  readonly playhead: PlayheadStore;
  readonly thumbnails: readonly { readonly time: number; readonly url: string }[];
  readonly trim: VideoTrim;
  readonly waveform: Float32Array | null;
}

type DragTarget = "start" | "end" | "playhead";

export const minimumClipSeconds = 0.2;

export function VideoTrimBar<InputProps extends VideoTrimBarProps>({
  duration,
  isPlaying,
  keyframes,
  labels,
  onSeek,
  onTogglePlayback,
  onTrimChange,
  playhead,
  thumbnails,
  trim,
  waveform,
}: Readonly<InputProps>): React.JSX.Element {
  const stripRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef<DragTarget | null>(null);
  const safeDuration = duration || 1;
  const startPercent = (trim.start / safeDuration) * 100;
  const endPercent = (trim.end / safeDuration) * 100;

  function readTime(clientX: number) {
    const rect = stripRef.current?.getBoundingClientRect();
    if (!rect || rect.width === 0) return 0;
    return Math.min(1, Math.max(0, (clientX - rect.left) / rect.width)) * duration;
  }

  function moveTarget(target: DragTarget, time: number) {
    if (target === "start") {
      const latest = trim.end - minimumClipSeconds;
      const start = keyframes
        ? snapToKeyframe(keyframes, time, latest)
        : Math.max(0, Math.min(time, latest));
      if (start !== trim.start) onTrimChange({ end: trim.end, start });
      onSeek(start);
    } else if (target === "end") {
      const end = Math.max(time, trim.start + minimumClipSeconds);
      onTrimChange({ end: Math.min(duration, end), start: trim.start });
      onSeek(Math.min(duration, end));
    } else {
      onSeek(Math.min(trim.end, Math.max(trim.start, time)));
    }
  }

  function startDrag<EventType extends PointerEvent<HTMLElement>>(
    target: DragTarget,
    event: Readonly<EventType>,
  ) {
    event.preventDefault();
    event.stopPropagation();
    event.currentTarget.setPointerCapture(event.pointerId);
    dragRef.current = target;
    if (target === "playhead") moveTarget(target, readTime(event.clientX));
  }

  function drag<EventType extends PointerEvent<HTMLElement>>(event: Readonly<EventType>) {
    if (dragRef.current) moveTarget(dragRef.current, readTime(event.clientX));
  }

  function endDrag() {
    dragRef.current = null;
  }

  function nudge<EventType extends KeyboardEvent<HTMLElement>>(
    target: DragTarget,
    event: Readonly<EventType>,
  ) {
    const direction =
      event.key === "ArrowLeft" || event.key === "ArrowDown"
        ? -1
        : event.key === "ArrowRight" || event.key === "ArrowUp"
          ? 1
          : 0;
    if (direction === 0) return;
    event.preventDefault();
    if (target === "start" && keyframes) {
      moveTarget(
        target,
        stepKeyframe(keyframes, trim.start, direction, trim.end - minimumClipSeconds),
      );
      return;
    }
    const step = event.shiftKey ? 1 : 0.1;
    const value = target === "start" ? trim.start : target === "end" ? trim.end : playhead.get();
    moveTarget(target, value + direction * step);
  }

  const handleClassName =
    "absolute inset-y-0 z-10 flex w-4 cursor-ew-resize touch-none items-center justify-center bg-ios-yellow text-black/70 outline-none focus-within:ring-2 focus-within:ring-ios-tint [&_svg]:size-3.5";

  return (
    <div className="flex items-center gap-3">
      <button
        type="button"
        aria-label={isPlaying ? labels.pause : labels.play}
        className={cn(
          "flex size-11 shrink-0 items-center justify-center rounded-full text-ios-label outline-none focus-visible:ring-2 focus-visible:ring-ios-tint/60 active:scale-[0.92] [&_svg]:size-4.5",
          iosGlassClassName,
        )}
        onClick={onTogglePlayback}
      >
        {isPlaying ? <PauseFillIcon /> : <PlayFillIcon className="translate-x-px" />}
      </button>
      <div
        ref={stripRef}
        className="relative mx-4 h-12 min-w-0 flex-1 touch-none select-none"
        onPointerDown={function scrub<EventType extends React.PointerEvent<HTMLDivElement>>(
          event: Readonly<EventType>,
        ) {
          startDrag("playhead", event);
        }}
        onPointerMove={drag}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
      >
        <div className="relative flex size-full overflow-hidden rounded-ios-sm bg-ios-fill">
          {thumbnails.map(function renderThumbnail(thumbnail) {
            return (
              <picture className="contents" key={thumbnail.time}>
                <img
                  src={thumbnail.url}
                  alt=""
                  className="h-full min-w-0 flex-1 object-cover"
                  draggable={false}
                />
              </picture>
            );
          })}
          {waveform ? <VideoWaveform peaks={waveform} /> : null}
        </div>
        <div
          aria-hidden="true"
          className="absolute inset-y-0 left-0 rounded-l-ios-sm bg-black/55"
          style={{ width: `${startPercent}%` }}
        />
        <div
          aria-hidden="true"
          className="absolute inset-y-0 right-0 rounded-r-ios-sm bg-black/55"
          style={{ width: `${100 - endPercent}%` }}
        />
        <div
          className="absolute inset-y-0 rounded-ios-sm border-y-[3px] border-ios-yellow"
          style={{ left: `${startPercent}%`, right: `${100 - endPercent}%` }}
        >
          <span
            className={cn(handleClassName, "-left-4 rounded-l-ios-sm")}
            onPointerDown={function dragStart<
              EventType extends React.PointerEvent<HTMLSpanElement>,
            >(event: Readonly<EventType>) {
              startDrag("start", event);
            }}
            onPointerMove={drag}
            onPointerUp={endDrag}
            onPointerCancel={endDrag}
          >
            <input
              type="range"
              step="0.1"
              aria-label={labels.trimStart}
              min={0}
              max={Math.round(duration * 10) / 10}
              value={Math.round(trim.start * 10) / 10}
              aria-valuetext={formatClock(trim.start)}
              onKeyDown={function nudgeStart<
                EventType extends React.KeyboardEvent<HTMLInputElement>,
              >(event: Readonly<EventType>) {
                nudge("start", event);
              }}
              onChange={function changeValue(event: {
                readonly currentTarget: { readonly valueAsNumber: number };
              }) {
                const next = event.currentTarget.valueAsNumber;
                moveTarget("start", next);
              }}
              className="sr-only"
            />
            <ChevronLeftIcon strokeWidth={3.2} />
          </span>
          <span
            className={cn(handleClassName, "-right-4 rounded-r-ios-sm")}
            onPointerDown={function dragEnd<EventType extends React.PointerEvent<HTMLSpanElement>>(
              event: Readonly<EventType>,
            ) {
              startDrag("end", event);
            }}
            onPointerMove={drag}
            onPointerUp={endDrag}
            onPointerCancel={endDrag}
          >
            <input
              type="range"
              step="0.1"
              aria-label={labels.trimEnd}
              min={0}
              max={Math.round(duration * 10) / 10}
              value={Math.round(trim.end * 10) / 10}
              aria-valuetext={formatClock(trim.end)}
              onKeyDown={function nudgeEnd<EventType extends React.KeyboardEvent<HTMLInputElement>>(
                event: Readonly<EventType>,
              ) {
                nudge("end", event);
              }}
              onChange={function changeValue(event: {
                readonly currentTarget: { readonly valueAsNumber: number };
              }) {
                const next = event.currentTarget.valueAsNumber;
                moveTarget("end", next);
              }}
              className="sr-only"
            />
            <ChevronRightIcon strokeWidth={3.2} />
          </span>
        </div>
        <VideoTrimPlayhead
          onSeek={function seekTo(time) {
            moveTarget("playhead", time);
          }}
          duration={duration}
          label={labels.playhead}
          playhead={playhead}
          trim={trim}
          onKeyDown={function nudgePlayhead<EventType extends React.KeyboardEvent<HTMLElement>>(
            event: Readonly<EventType>,
          ) {
            nudge("playhead", event);
          }}
        />
      </div>
    </div>
  );
}
