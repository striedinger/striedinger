"use client";

import { useState, useSyncExternalStore } from "react";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { TimersMessageKey } from "./timers-messages";

import { IosSegmentedControl } from "../../../../../../components/ios/ios-segmented-control";
import { CountdownPanel } from "./countdown-panel";
import { PomodoroPanel } from "./pomodoro-panel";
import { StopwatchPanel } from "./stopwatch-panel";
import { TimerPanel } from "./timer-panel";

type TimerMode = "stopwatch" | "timer" | "pomodoro" | "countdown";

interface TimersProps {
  locale: string;
  messages: ToolMessages<TimersMessageKey>;
}

function subscribeToNothing() {
  return function unsubscribe() {};
}

function getSharedTarget() {
  return new URLSearchParams(window.location.search).get("to") ?? "";
}

function getServerSharedTarget() {
  return "";
}

/** All four timers stay mounted, so one keeps running while another is on screen. */
export function Timers({ locale, messages }: TimersProps) {
  const sharedTarget = useSyncExternalStore(
    subscribeToNothing,
    getSharedTarget,
    getServerSharedTarget,
  );
  const [chosenMode, setChosenMode] = useState<TimerMode | null>(null);
  const mode = chosenMode ?? (sharedTarget ? "countdown" : "stopwatch");

  return (
    <>
      <IosSegmentedControl
        label={messages.Mode}
        value={mode}
        options={[
          { value: "stopwatch", label: messages.Stopwatch },
          { value: "timer", label: messages.Timer },
          { value: "pomodoro", label: messages.Pomodoro },
          { value: "countdown", label: messages.Countdown },
        ]}
        onChange={setChosenMode}
      />
      <div hidden={mode !== "stopwatch"} className="flex flex-col gap-6">
        <StopwatchPanel locale={locale} messages={messages} isActive={mode === "stopwatch"} />
      </div>
      <div hidden={mode !== "timer"} className="flex flex-col gap-6">
        <TimerPanel locale={locale} messages={messages} isActive={mode === "timer"} />
      </div>
      <div hidden={mode !== "pomodoro"} className="flex flex-col gap-6">
        <PomodoroPanel locale={locale} messages={messages} isActive={mode === "pomodoro"} />
      </div>
      <div hidden={mode !== "countdown"} className="flex flex-col gap-6">
        <CountdownPanel locale={locale} messages={messages} sharedTarget={sharedTarget} />
      </div>
    </>
  );
}
