"use client";
import type * as React from "react";

import { Text } from "@workspace/ui/components/text";
import { useEffect, useState } from "react";

import { formatElapsedTime } from "./sudoku";

interface SudokuTimerProps {
  readonly completedSeconds?: number | undefined;
  readonly startedAt?: number | undefined;
}

export function SudokuTimer({ completedSeconds, startedAt }: SudokuTimerProps): React.JSX.Element {
  const [elapsedSeconds, setElapsedSeconds] = useState(0);

  useEffect(
    function updateTimer(): (() => void) | undefined {
      if (completedSeconds !== undefined || startedAt === undefined) {
        return undefined;
      }
      const timerStartedAt = startedAt;

      function calculateElapsedTime() {
        setElapsedSeconds(Math.floor((Date.now() - timerStartedAt) / 1_000));
      }

      calculateElapsedTime();
      const intervalId = window.setInterval(calculateElapsedTime, 1_000);

      return function stopTimer() {
        window.clearInterval(intervalId);
      };
    },
    [completedSeconds, startedAt],
  );

  return (
    <Text
      family="rounded"
      aria-live="off"
      className="text-ios-title3 font-semibold text-ios-label tabular-nums"
    >
      {formatElapsedTime(completedSeconds ?? (startedAt === undefined ? 0 : elapsedSeconds))}
    </Text>
  );
}
