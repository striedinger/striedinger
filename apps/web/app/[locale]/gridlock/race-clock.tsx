"use client";
import type * as React from "react";

import { useEffect, useRef } from "react";

import { formatRaceTime } from "./race-time";

interface RaceClockProps {
  readonly label: string;
  readonly readClock: () => number | null;
}

export function RaceClock({ label, readClock }: RaceClockProps): React.JSX.Element {
  const output = useRef<HTMLSpanElement>(null);

  useEffect(
    function runClock() {
      let frame = 0;
      function paint() {
        frame = requestAnimationFrame(paint);
        const seconds = readClock();
        if (output.current !== null) output.current.textContent = formatRaceTime(seconds ?? 0);
      }
      paint();
      return function stopClock() {
        cancelAnimationFrame(frame);
      };
    },
    [readClock],
  );

  return (
    <span className="flex flex-col items-end leading-none">
      <span className="text-ios-caption2 font-semibold tracking-wide text-white/60 uppercase">
        {label}
      </span>
      <span ref={output} className="text-ios-title3 font-bold text-white tabular-nums">
        0:00.00
      </span>
    </span>
  );
}
