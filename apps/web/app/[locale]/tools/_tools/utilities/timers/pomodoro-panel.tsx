"use client";
import type * as React from "react";

import { cn } from "@workspace/ui/lib/utils";
import { useState } from "react";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { TimersMessageKey } from "./timers-messages";

import { iosFilledButtonClassName } from "../../../../../../components/ios/ios-button-styles";
import { IosListSection } from "../../../../../../components/ios/ios-list-section";
import { IosSwitchRow } from "../../../../../../components/ios/ios-switch-row";
import { IosValueRow } from "../../../../../../components/ios/ios-value-row";
import { ToolSliderRow } from "../../../../../../components/tools/tool-slider-row";
import { getNumberFormat } from "../../../../../../lib/intl-cache";
import { notifyInBackground, playAlarmSound, prepareAlarmSound } from "./alarm";
import { NotificationSwitch } from "./notification-switch";
import { RemainingTime } from "./remaining-time";
import { getNextPomodoroPhase, type PomodoroPhase } from "./timer-math";
import { useCountdown } from "./use-countdown";

interface PomodoroPanelProps {
  readonly isActive: boolean;
  readonly locale: string;
  readonly messages: ToolMessages<TimersMessageKey>;
}

const phaseLabelKeys = {
  focus: "Focus",
  shortBreak: "Short break",
  longBreak: "Long break",
} as const satisfies Record<PomodoroPhase, TimersMessageKey>;

const secondaryButtonClassName =
  "flex h-12.5 items-center justify-center rounded-full bg-ios-fill px-5 text-ios-body font-semibold text-ios-label outline-none select-none focus-visible:ring-2 focus-visible:ring-ios-tint/50 active:scale-[0.97] disabled:opacity-50";

export function PomodoroPanel({
  isActive,
  locale,
  messages,
}: PomodoroPanelProps): React.JSX.Element {
  const minuteFormat = getNumberFormat(locale, {
    style: "unit",
    unit: "minute",
    unitDisplay: "short",
  });
  function formatMinutes(minutes: number) {
    return minuteFormat.format(minutes);
  }
  const [lengths, setLengths] = useState({ focus: 25, shortBreak: 5, longBreak: 15 });
  const [roundsBeforeLongBreak, setRoundsBeforeLongBreak] = useState(4);
  const [autoStart, setAutoStart] = useState(false);
  const [playsSound, setPlaysSound] = useState(true);
  const [phase, setPhase] = useState<PomodoroPhase>("focus");
  const [completedFocusSessions, setCompletedFocusSessions] = useState(0);
  const countdown = useCountdown(function finishPhase() {
    advance(true);
  });
  const { status } = countdown.state;
  const phaseDuration = lengths[phase] * 60_000;

  function advance(isFinished: boolean) {
    const completed = completedFocusSessions + (phase === "focus" && isFinished ? 1 : 0);
    const nextPhase = getNextPomodoroPhase(phase, completed, roundsBeforeLongBreak);
    setCompletedFocusSessions(completed);
    setPhase(nextPhase);
    if (isFinished) {
      if (playsSound) playAlarmSound();
      notifyInBackground(
        messages[phaseLabelKeys[nextPhase]],
        nextPhase === "focus" ? messages["Time to focus."] : messages["Time for a break."],
      );
    }
    if (isFinished && autoStart) countdown.start(lengths[nextPhase] * 60_000);
    else countdown.reset();
  }

  function updateLength(key: PomodoroPhase, minutes: number) {
    setLengths({ ...lengths, [key]: minutes });
  }

  return (
    <>
      <RemainingTime
        label={messages[phaseLabelKeys[phase]]}
        showInTitle={isActive}
        state={
          status === "idle" ? { ...countdown.state, duration: phaseDuration } : countdown.state
        }
      />
      <div className="grid grid-cols-3 gap-3">
        <button
          type="button"
          className={secondaryButtonClassName}
          onClick={function resetCycle() {
            countdown.reset();
            setPhase("focus");
            setCompletedFocusSessions(0);
          }}
        >
          {messages.Reset}
        </button>
        <button
          type="button"
          className={cn(iosFilledButtonClassName, "px-3", status === "running" && "bg-ios-orange")}
          onClick={function togglePomodoro() {
            prepareAlarmSound();
            if (status === "running") countdown.pause();
            else if (status === "paused") countdown.resume();
            else countdown.start(phaseDuration);
          }}
        >
          {status === "running"
            ? messages.Pause
            : status === "paused"
              ? messages.Resume
              : messages.Start}
        </button>
        <button
          type="button"
          className={secondaryButtonClassName}
          onClick={function skipPhase() {
            advance(false);
          }}
        >
          {messages.Skip}
        </button>
      </div>
      <IosListSection className="px-0">
        <IosValueRow
          label={messages["Focus sessions completed"]}
          value={`${completedFocusSessions % roundsBeforeLongBreak} / ${roundsBeforeLongBreak}`}
        />
      </IosListSection>
      <IosListSection className="px-0">
        <ToolSliderRow
          label={messages["Focus length"]}
          min={5}
          max={90}
          step={5}
          value={lengths.focus}
          formatValue={formatMinutes}
          onChange={function updateFocus(value) {
            updateLength("focus", value);
          }}
        />
        <ToolSliderRow
          label={messages["Short break length"]}
          min={1}
          max={30}
          value={lengths.shortBreak}
          formatValue={formatMinutes}
          onChange={function updateShortBreak(value) {
            updateLength("shortBreak", value);
          }}
        />
        <ToolSliderRow
          label={messages["Long break length"]}
          min={5}
          max={60}
          step={5}
          value={lengths.longBreak}
          formatValue={formatMinutes}
          onChange={function updateLongBreak(value) {
            updateLength("longBreak", value);
          }}
        />
        <ToolSliderRow
          label={messages["Focus sessions before a long break"]}
          min={2}
          max={8}
          value={roundsBeforeLongBreak}
          onChange={setRoundsBeforeLongBreak}
        />
      </IosListSection>
      <IosListSection className="px-0">
        <IosSwitchRow
          label={messages["Start the next session automatically"]}
          checked={autoStart}
          onCheckedChange={setAutoStart}
        />
        <IosSwitchRow
          label={messages["Play a sound"]}
          checked={playsSound}
          onCheckedChange={setPlaysSound}
        />
        <NotificationSwitch label={messages["Notify me in the background"]} />
      </IosListSection>
    </>
  );
}
