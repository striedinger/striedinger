"use client";
import type * as React from "react";

import { PauseFillIcon } from "@workspace/icons/pause-fill-icon";
import { PlayFillIcon } from "@workspace/icons/play-fill-icon";
import { Text } from "@workspace/ui/components/text";
import { cn } from "@workspace/ui/lib/utils";

import { iosGlassClassName } from "../../../../../../components/ios/ios-glass";
import { formatTime } from "../shared/format-time";

interface RecordingControlsProps {
  readonly elapsed: number;
  readonly labels: {
    readonly pause: string;
    readonly paused: string;
    readonly recording: string;
    readonly resume: string;
    readonly stop: string;
  };
  readonly onPause: () => void;
  readonly onResume: () => void;
  readonly onStop: () => void;
  readonly state: "recording" | "paused";
}

export function RecordingControls({
  elapsed,
  labels,
  onPause,
  onResume,
  onStop,
  state,
}: RecordingControlsProps): React.JSX.Element {
  const isPaused = state === "paused";
  return (
    <div
      className={cn(
        iosGlassClassName,
        "mx-4 flex items-center justify-between gap-4 rounded-ios-xl px-5 py-3",
      )}
    >
      <div role="timer" aria-live="off" className="flex items-center gap-3">
        <span
          aria-hidden="true"
          className={cn(
            "size-3 rounded-full bg-ios-red",
            isPaused ? "opacity-40" : "motion-safe:animate-pulse",
          )}
        />
        <Text className="font-mono text-ios-title3 tabular-nums">{formatTime(elapsed, false)}</Text>
        <Text className="text-ios-footnote text-ios-secondary-label">
          {isPaused ? labels.paused : labels.recording}
        </Text>
      </div>
      <div className="flex items-center gap-2">
        <button
          type="button"
          aria-label={isPaused ? labels.resume : labels.pause}
          className="flex size-11 items-center justify-center rounded-full bg-ios-fill text-ios-label outline-none focus-visible:ring-2 focus-visible:ring-ios-tint/50"
          onClick={isPaused ? onResume : onPause}
        >
          {isPaused ? <PlayFillIcon className="size-5" /> : <PauseFillIcon className="size-5" />}
        </button>
        <button
          type="button"
          aria-label={labels.stop}
          className="flex size-11 items-center justify-center rounded-full bg-ios-red outline-none focus-visible:ring-2 focus-visible:ring-ios-tint/50"
          onClick={onStop}
        >
          <span aria-hidden="true" className="size-4 rounded-sm bg-white" />
        </button>
      </div>
    </div>
  );
}
