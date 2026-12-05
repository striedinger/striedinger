"use client";

import { Text } from "@workspace/ui/components/text";
import { useEffect, useRef } from "react";

import type { CountdownState } from "./use-countdown";

import { useNow } from "../shared/use-now";
import { formatCountdown } from "./timer-math";

interface RemainingTimeProps {
  label: string;
  /** Shows the time left in the tab title, for the panel that is on screen. */
  showInTitle: boolean;
  state: CountdownState;
}

function getRemaining(state: CountdownState, now: number) {
  switch (state.status) {
    case "running":
      return now ? Math.max(0, state.endAt - now) : state.remaining;
    case "paused":
      return state.remaining;
    case "finished":
      return 0;
    case "idle":
      return state.duration;
  }
}

/**
 * The time left, with a progress bar, updated a few times per second while running. It also
 * shows the time left in the tab title so it can be seen from other tabs.
 */
export function RemainingTime({ label, showInTitle, state }: RemainingTimeProps) {
  const now = useNow(state.status === "running" ? 250 : 60_000);
  const remaining = getRemaining(state, now);
  const text = formatCountdown(remaining);
  const progress = state.duration > 0 ? 1 - remaining / state.duration : 0;
  const originalTitleRef = useRef<string | null>(null);
  const titleState =
    showInTitle && (state.status === "running" || state.status === "paused") ? state : null;

  useEffect(
    function showRemainingInTitle() {
      if (titleState === null) {
        if (originalTitleRef.current !== null) document.title = originalTitleRef.current;
        return;
      }
      const originalTitle = (originalTitleRef.current ??= document.title);
      function writeTitle() {
        if (titleState === null) return;
        document.title = `${formatCountdown(getRemaining(titleState, Date.now()))} · ${originalTitle}`;
      }
      writeTitle();
      if (titleState.status !== "running") return;
      const intervalId = window.setInterval(writeTitle, 1_000);
      return function stopTitleUpdates() {
        window.clearInterval(intervalId);
      };
    },
    [titleState],
  );

  useEffect(function restoreTitleOnUnmount() {
    return function restoreTitle() {
      if (originalTitleRef.current !== null) document.title = originalTitleRef.current;
    };
  }, []);

  return (
    <div className="flex flex-col items-center gap-4 rounded-ios-xl bg-ios-grouped-cell px-6 py-8">
      <Text className="text-ios-subheadline font-semibold text-ios-secondary-label">{label}</Text>
      <Text
        role="timer"
        className="text-[64px] leading-none font-extralight tracking-tight text-ios-label tabular-nums"
      >
        {text}
      </Text>
      <div className="h-1.5 w-full overflow-hidden rounded-full bg-ios-fill">
        <div
          className="h-full rounded-full bg-ios-tint transition-[width] duration-200 ease-linear motion-reduce:transition-none"
          style={{ width: `${Math.min(100, progress * 100)}%` }}
        />
      </div>
    </div>
  );
}
