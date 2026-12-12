"use client";
import type * as React from "react";

import { useEffect, useState } from "react";

interface PlaybackProgressProps {
  readonly durationMs: number;
  readonly elapsedMs: number;
  readonly isPlaying: boolean;
  readonly labels: { readonly playbackPosition: string; readonly progressValue: string };
}

export function PlaybackProgress({
  durationMs,
  elapsedMs: initialElapsedMs,
  isPlaying,
  labels,
}: PlaybackProgressProps): React.JSX.Element {
  const [secondsSinceReading, setSecondsSinceReading] = useState(0);

  useEffect(
    function countSecondsWhilePlaying(): (() => void) | undefined {
      if (!isPlaying) return undefined;
      const interval = window.setInterval(function countSecond() {
        setSecondsSinceReading(function addSecond(seconds) {
          return seconds + 1;
        });
      }, 1_000);
      return function stopCounting() {
        window.clearInterval(interval);
      };
    },
    [isPlaying],
  );

  const elapsedMs = Math.min(durationMs, initialElapsedMs + secondsSinceReading * 1_000);
  const fraction = durationMs > 0 ? elapsedMs / durationMs : 0;
  const elapsed = formatTrackTime(elapsedMs);
  const total = formatTrackTime(durationMs);

  return (
    <div className="flex flex-col gap-1.5">
      <div className="h-1.25 overflow-hidden rounded-full bg-ios-label/15">
        <progress
          className="sr-only"
          aria-label={labels.playbackPosition}
          aria-valuetext={labels.progressValue
            .replace("{elapsed}", elapsed)
            .replace("{total}", total)}
          max={Math.round(durationMs / 1_000)}
          value={Math.round(elapsedMs / 1_000)}
        />
        <div
          className="h-full origin-left rounded-full bg-ios-label transition-transform duration-1000 ease-linear motion-reduce:transition-none"
          style={{ transform: `scaleX(${fraction})` }}
        />
      </div>
      <div
        aria-hidden="true"
        className="flex justify-between text-ios-caption2 font-medium text-ios-secondary-label tabular-nums"
      >
        <span>{elapsed}</span>
        <span>−{formatTrackTime(durationMs - elapsedMs)}</span>
      </div>
    </div>
  );
}

function formatTrackTime(milliseconds: number) {
  const totalSeconds = Math.max(0, Math.floor(milliseconds / 1_000));
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = String(totalSeconds % 60).padStart(2, "0");
  return `${minutes}:${seconds}`;
}
