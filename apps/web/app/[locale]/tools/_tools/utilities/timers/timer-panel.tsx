"use client";
import type * as React from "react";

import { cn } from "@workspace/ui/lib/utils";
import { useState } from "react";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { TimersMessageKey } from "./timers-messages";

import {
  iosChipButtonClassName,
  iosFilledButtonClassName,
} from "../../../../../../components/ios/ios-button-styles";
import { IosGroupedPane } from "../../../../../../components/ios/ios-grouped-pane";
import { IosListSection } from "../../../../../../components/ios/ios-list-section";
import { IosSwitchRow } from "../../../../../../components/ios/ios-switch-row";
import { ToolNumberRow } from "../../../../../../components/tools/tool-number-row";
import { getNumberFormat } from "../../../../../../lib/intl-cache";
import { notifyInBackground, playAlarmSound, prepareAlarmSound } from "./alarm";
import { NotificationSwitch } from "./notification-switch";
import { RemainingTime } from "./remaining-time";
import { useCountdown } from "./use-countdown";

interface TimerPanelProps {
  readonly isActive: boolean;
  readonly locale: string;
  readonly messages: ToolMessages<TimersMessageKey>;
}

const presetMinutes = [1, 3, 5, 10, 15, 30, 60] as const;

function clampField(value: number, maximum: number) {
  return Number.isFinite(value) ? Math.min(maximum, Math.max(0, Math.trunc(value))) : 0;
}

export function TimerPanel({ isActive, locale, messages }: TimerPanelProps): React.JSX.Element {
  const [hours, setHours] = useState(0);
  const [minutes, setMinutes] = useState(5);
  const [seconds, setSeconds] = useState(0);
  const [playsSound, setPlaysSound] = useState(true);
  const countdown = useCountdown(function finishTimer() {
    if (playsSound) playAlarmSound();
    notifyInBackground(messages["Time’s up"], messages["Your timer has finished."]);
  });
  const { status } = countdown.state;
  const duration = (hours * 3_600 + minutes * 60 + seconds) * 1_000;
  const isIdle = status === "idle" || status === "finished";
  const presetFormat = getNumberFormat(locale, {
    style: "unit",
    unit: "minute",
    unitDisplay: "short",
  });

  function startTimer(milliseconds: number) {
    if (milliseconds <= 0) return;
    prepareAlarmSound();
    countdown.start(milliseconds);
  }

  return (
    <>
      <RemainingTime
        label={status === "finished" ? messages["Time’s up"] : messages["Time left"]}
        showInTitle={isActive}
        state={isIdle && status !== "finished" ? { ...countdown.state, duration } : countdown.state}
      />
      <div className="grid grid-cols-2 gap-3">
        <button
          type="button"
          disabled={status === "idle"}
          className="flex h-12.5 items-center justify-center rounded-full bg-ios-fill px-6 text-ios-body font-semibold text-ios-label outline-none select-none focus-visible:ring-2 focus-visible:ring-ios-tint/50 active:scale-[0.97] disabled:opacity-50"
          onClick={function resetTimer() {
            countdown.reset();
          }}
        >
          {messages.Reset}
        </button>
        <button
          type="button"
          disabled={isIdle && duration <= 0}
          className={cn(iosFilledButtonClassName, status === "running" && "bg-ios-orange")}
          onClick={function toggleTimer() {
            if (status === "running") countdown.pause();
            else if (status === "paused") countdown.resume();
            else startTimer(duration);
          }}
        >
          {status === "running"
            ? messages.Pause
            : status === "paused"
              ? messages.Resume
              : messages.Start}
        </button>
      </div>
      <IosGroupedPane heading={messages.Presets} headingId="timer-presets">
        <div className="flex flex-wrap gap-2">
          {presetMinutes.map(function renderPreset(preset) {
            return (
              <button
                key={preset}
                type="button"
                className={iosChipButtonClassName}
                onClick={function startPreset() {
                  setHours(Math.floor(preset / 60));
                  setMinutes(preset % 60);
                  setSeconds(0);
                  startTimer(preset * 60_000);
                }}
              >
                {presetFormat.format(preset)}
              </button>
            );
          })}
        </div>
      </IosGroupedPane>
      <IosListSection className="px-0">
        <ToolNumberRow
          label={messages.Hours}
          min={0}
          max={99}
          step={1}
          value={hours}
          onChange={function updateHours(value) {
            setHours(clampField(value, 99));
          }}
        />
        <ToolNumberRow
          label={messages.Minutes}
          min={0}
          max={59}
          step={1}
          value={minutes}
          onChange={function updateMinutes(value) {
            setMinutes(clampField(value, 59));
          }}
        />
        <ToolNumberRow
          label={messages.Seconds}
          min={0}
          max={59}
          step={1}
          value={seconds}
          onChange={function updateSeconds(value) {
            setSeconds(clampField(value, 59));
          }}
        />
      </IosListSection>
      <IosListSection className="px-0">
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
