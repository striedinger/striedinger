"use client";

import { PauseFillIcon } from "@workspace/icons/pause-fill-icon";
import { PlayFillIcon } from "@workspace/icons/play-fill-icon";
import { Text } from "@workspace/ui/components/text";

import type { TimeRange } from "./time-range-scrubber";

import { formatTime } from "./format-time";
import { TimeRangeScrubber } from "./time-range-scrubber";

interface TrimPlaybackBarProps {
  duration: number;
  isPlaying: boolean;
  labels: { end: string; pause: string; play: string; start: string; trim: string };
  onChange: (range: TimeRange) => void;
  onSeek: (time: number) => void;
  onTogglePlayback: () => void;
  playhead: number | null;
  range: TimeRange;
}

/** A play button beside a trim scrubber, with the selection's start, end, and length below. */
export function TrimPlaybackBar({
  duration,
  isPlaying,
  labels,
  onChange,
  onSeek,
  onTogglePlayback,
  playhead,
  range,
}: TrimPlaybackBarProps) {
  return (
    <section aria-label={labels.trim} className="flex flex-col gap-3 px-4">
      <div className="flex items-center gap-3">
        <button
          type="button"
          aria-label={isPlaying ? labels.pause : labels.play}
          className="flex size-11 shrink-0 items-center justify-center rounded-full bg-ios-fill text-ios-label outline-none focus-visible:ring-2 focus-visible:ring-ios-tint/50"
          onClick={onTogglePlayback}
        >
          {isPlaying ? <PauseFillIcon className="size-5" /> : <PlayFillIcon className="size-5" />}
        </button>
        <TimeRangeScrubber
          className="flex-1"
          duration={duration}
          range={range}
          playhead={playhead}
          minimumLength={0.1}
          startLabel={labels.start}
          endLabel={labels.end}
          onChange={onChange}
          onSeek={onSeek}
        />
      </div>
      <Text className="text-center text-ios-footnote text-ios-secondary-label tabular-nums">
        {formatTime(range.start)} – {formatTime(range.end)} · {formatTime(range.end - range.start)}
      </Text>
    </section>
  );
}
