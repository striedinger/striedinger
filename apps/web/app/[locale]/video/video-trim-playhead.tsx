"use client";
import type * as React from "react";
import type { KeyboardEvent } from "react";

import type { PlayheadStore } from "./playhead-store";
import type { VideoTrim } from "./types";

import { formatClock } from "./captions";
import { usePlayheadTime } from "./playhead-store";

interface VideoTrimPlayheadProps {
  readonly duration: number;
  readonly label: string;
  readonly onSeek: (time: number) => void;
  readonly onKeyDown: <EventType extends KeyboardEvent<HTMLElement>>(
    event: Readonly<EventType>,
  ) => void;
  readonly playhead: PlayheadStore;
  readonly trim: VideoTrim;
}

export function VideoTrimPlayhead({
  duration,
  label,
  onSeek,
  onKeyDown,
  playhead,
  trim,
}: VideoTrimPlayheadProps): React.JSX.Element {
  const time = usePlayheadTime(playhead);
  const percent = (Math.min(Math.max(time, trim.start), trim.end) / (duration || 1)) * 100;
  return (
    <input
      type="range"
      step="0.1"
      aria-label={label}
      min={Math.round(trim.start * 10) / 10}
      max={Math.round(trim.end * 10) / 10}
      value={Math.round(time * 10) / 10}
      aria-valuetext={formatClock(time)}
      onKeyDown={onKeyDown}
      onChange={function changeValue(event: {
        readonly currentTarget: { readonly valueAsNumber: number };
      }) {
        const next = event.currentTarget.valueAsNumber;
        onSeek(next);
      }}
      className="absolute -inset-y-1 z-20 w-1 -translate-x-1/2 appearance-none rounded-full bg-white shadow-ios-raised outline-none focus-visible:ring-2 focus-visible:ring-ios-tint [&::-moz-range-thumb]:opacity-0 [&::-webkit-slider-thumb]:appearance-none"
      style={{ left: `${percent}%` }}
    />
  );
}
