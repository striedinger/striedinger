"use client";

import { useEffect, useRef } from "react";

import { formatStopwatch } from "./timer-math";

interface StopwatchDisplayProps {
  /** Milliseconds counted before the current run. */
  accumulated: number;
  isVisible: boolean;
  /** `performance.now()` when the current run started, or `null` while stopped. */
  startedAt: number | null;
}

/**
 * Paints the elapsed time each animation frame by writing the text directly, so the
 * stopwatch never re-renders React, and stops painting while hidden.
 */
export function StopwatchDisplay({ accumulated, isVisible, startedAt }: StopwatchDisplayProps) {
  const displayRef = useRef<HTMLSpanElement>(null);

  useEffect(
    function paintElapsedTime() {
      const display = displayRef.current;
      if (!display) return;
      if (startedAt === null || !isVisible) {
        display.textContent = formatStopwatch(
          accumulated + (startedAt === null ? 0 : performance.now() - startedAt),
        );
        return;
      }
      let frameId = 0;
      function paintFrame() {
        if (display && startedAt !== null) {
          display.textContent = formatStopwatch(accumulated + performance.now() - startedAt);
        }
        frameId = requestAnimationFrame(paintFrame);
      }
      paintFrame();
      return function stopPainting() {
        cancelAnimationFrame(frameId);
      };
    },
    [accumulated, isVisible, startedAt],
  );

  return (
    <span
      ref={displayRef}
      role="timer"
      className="text-[64px] leading-none font-extralight tracking-tight text-ios-label tabular-nums"
    />
  );
}
