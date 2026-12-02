"use client";

import { useEffect, useEffectEvent, useState } from "react";

export interface CountdownState {
  duration: number;
  /** Epoch milliseconds when a running countdown ends. */
  endAt: number;
  /** Milliseconds left while paused. */
  remaining: number;
  status: "idle" | "running" | "paused" | "finished";
}

const idleState: CountdownState = { status: "idle", endAt: 0, remaining: 0, duration: 0 };

/**
 * A countdown that tracks its end time rather than counting ticks, so it stays accurate when
 * the browser throttles a background tab. Calls `onFinish` once when time is up.
 */
export function useCountdown(onFinish: () => void) {
  const [state, setState] = useState<CountdownState>(idleState);
  const finish = useEffectEvent(onFinish);

  useEffect(
    function scheduleFinish() {
      if (state.status !== "running") return;
      const timeoutId = window.setTimeout(
        function completeCountdown() {
          setState(function markFinished(current) {
            return { ...current, status: "finished", remaining: 0 };
          });
          finish();
        },
        Math.max(0, state.endAt - Date.now()),
      );
      return function cancelFinish() {
        window.clearTimeout(timeoutId);
      };
    },
    [state.status, state.endAt],
  );

  return {
    state,
    start(duration: number) {
      setState({ status: "running", endAt: Date.now() + duration, remaining: duration, duration });
    },
    pause() {
      if (state.status !== "running") return;
      setState({ ...state, status: "paused", remaining: Math.max(0, state.endAt - Date.now()) });
    },
    resume() {
      if (state.status !== "paused") return;
      setState({ ...state, status: "running", endAt: Date.now() + state.remaining });
    },
    reset() {
      setState(idleState);
    },
  };
}
