"use client";
import type * as React from "react";

import { useEffect, useRef } from "react";

import { formatStopwatch } from "./timer-math";

interface StopwatchDisplayProps {
  readonly accumulated: number;
  readonly isVisible: boolean;
  readonly startedAt: number | null;
}

export function StopwatchDisplay({
  accumulated,
  isVisible,
  startedAt,
}: StopwatchDisplayProps): React.JSX.Element {
  const displayRef = useRef<HTMLSpanElement>(null);

  useEffect(
    function paintElapsedTime(): (() => void) | undefined {
      const display = displayRef.current;
      if (!display) return undefined;
      if (startedAt === null || !isVisible) {
        display.textContent = formatStopwatch(
          accumulated + (startedAt === null ? 0 : performance.now() - startedAt),
        );
        return undefined;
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
