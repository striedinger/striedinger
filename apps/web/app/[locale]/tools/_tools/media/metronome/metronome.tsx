"use client";

import { Text } from "@workspace/ui/components/text";
import { useEffect, useRef, useState } from "react";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { MetronomeMessageKey } from "./metronome-messages";
import type {
  MetronomeSettings,
  SchedulerPosition,
  Subdivision,
  TimeSignature,
} from "./metronome-schedule";
import type { MetronomeSound } from "./metronome-sounds";

import { iosChipButtonClassName } from "../../../../../../components/ios/ios-button-styles";
import { IosListSection } from "../../../../../../components/ios/ios-list-section";
import { IosSwitchRow } from "../../../../../../components/ios/ios-switch-row";
import { formatMessage } from "../../../../../../components/tools/tool-messages";
import { ToolSelectRow } from "../../../../../../components/tools/tool-select-row";
import { ToolSliderRow } from "../../../../../../components/tools/tool-slider-row";
import { FloatingActionButton } from "../shared/floating-action-button";
import { MetronomeBeatIndicator } from "./metronome-beat-indicator";
import {
  beatAccents,
  maximumBpm,
  minimumBpm,
  scheduleTicks,
  subdivisions,
  tapTempo,
  timeSignatures,
} from "./metronome-schedule";
import { createNoiseBurst, metronomeSounds, scheduleSound } from "./metronome-sounds";

interface MetronomeProps {
  messages: ToolMessages<MetronomeMessageKey>;
}

interface RunningMetronome {
  context: AudioContext;
  gain: GainNode;
  noise: AudioBuffer;
  position: SchedulerPosition;
  /** Downbeats waiting to be shown, with the audio time each sounds. */
  queue: { beat: number; time: number }[];
  timer: number;
}

const lookaheadSeconds = 0.12;
const schedulerIntervalMilliseconds = 25;

const subdivisionLabelKeys = {
  1: "None",
  2: "Eighths",
  3: "Triplets",
  4: "Sixteenths",
} as const satisfies Record<Subdivision, MetronomeMessageKey>;

const soundLabelKeys = {
  beep: "Beep",
  click: "Click",
  "hi-hat": "Hi-Hat",
  wood: "Wood",
} as const satisfies Record<MetronomeSound, MetronomeMessageKey>;

/** The traditional Italian tempo marking for a speed. */
function tempoMarking(bpm: number) {
  if (bpm < 60) return "Largo";
  if (bpm < 76) return "Adagio";
  if (bpm < 108) return "Andante";
  if (bpm < 120) return "Moderato";
  if (bpm < 168) return "Allegro";
  return "Presto";
}

function formatPercent(value: number) {
  return `${Math.round(value * 100)}%`;
}

function formatBpm(value: number) {
  return `${value} BPM`;
}

function clampBpm(value: number) {
  return Math.min(maximumBpm, Math.max(minimumBpm, Math.round(value)));
}

export function Metronome({ messages }: MetronomeProps) {
  const [bpm, setBpm] = useState(100);
  const [timeSignature, setTimeSignature] = useState<TimeSignature>("4/4");
  const [subdivision, setSubdivision] = useState<Subdivision>(1);
  const [accentFirstBeat, setAccentFirstBeat] = useState(true);
  const [sound, setSound] = useState<MetronomeSound>("click");
  const [volume, setVolume] = useState(0.8);
  const [currentBeat, setCurrentBeat] = useState<number | null>(null);
  const [isRunning, setIsRunning] = useState(false);
  const runningRef = useRef<RunningMetronome | null>(null);
  const settingsRef = useRef<MetronomeSettings & { sound: MetronomeSound }>({
    accentFirstBeat,
    bpm,
    sound,
    subdivision,
    timeSignature,
  });
  const tapsRef = useRef<number[]>([]);
  const frameRef = useRef(0);
  const accents = beatAccents(timeSignature, accentFirstBeat);

  useEffect(
    function shareSettingsWithScheduler() {
      settingsRef.current = { accentFirstBeat, bpm, sound, subdivision, timeSignature };
    },
    [accentFirstBeat, bpm, sound, subdivision, timeSignature],
  );

  useEffect(
    function applyVolume() {
      const running = runningRef.current;
      running?.gain.gain.setTargetAtTime(volume, running.context.currentTime, 0.02);
    },
    [volume],
  );

  useEffect(function stopWhenHidden() {
    return function stopMetronome() {
      cancelAnimationFrame(frameRef.current);
      const running = runningRef.current;
      runningRef.current = null;
      if (running) {
        window.clearInterval(running.timer);
        void running.context.close();
      }
      setIsRunning(false);
      setCurrentBeat(null);
    };
  }, []);

  function stop() {
    cancelAnimationFrame(frameRef.current);
    const running = runningRef.current;
    runningRef.current = null;
    if (running) {
      window.clearInterval(running.timer);
      void running.context.close();
    }
    setIsRunning(false);
    setCurrentBeat(null);
  }

  function start() {
    const context = new AudioContext();
    const gain = context.createGain();
    gain.gain.value = volume;
    gain.connect(context.destination);
    const running: RunningMetronome = {
      context,
      gain,
      noise: createNoiseBurst(context),
      position: { index: 0, time: context.currentTime + 0.1 },
      queue: [],
      timer: 0,
    };
    function scheduleAhead() {
      const settings = settingsRef.current;
      const { position, ticks } = scheduleTicks(
        settings,
        running.position,
        context.currentTime + lookaheadSeconds,
      );
      running.position = position;
      for (const tick of ticks) {
        scheduleSound(context, gain, settings.sound, tick.kind, tick.time, running.noise);
        if (tick.part === 0) running.queue.push({ beat: tick.beat, time: tick.time });
      }
    }
    function showBeats() {
      let shown: number | null = null;
      while (
        running.queue.length > 0 &&
        (running.queue[0]?.time ?? Infinity) <= context.currentTime
      ) {
        shown = running.queue.shift()?.beat ?? shown;
      }
      if (shown !== null) setCurrentBeat(shown);
      frameRef.current = requestAnimationFrame(showBeats);
    }
    scheduleAhead();
    running.timer = window.setInterval(scheduleAhead, schedulerIntervalMilliseconds);
    runningRef.current = running;
    frameRef.current = requestAnimationFrame(showBeats);
    setIsRunning(true);
  }

  function restartBar() {
    const running = runningRef.current;
    if (running) running.position = { index: 0, time: running.position.time };
  }

  return (
    <div className="flex flex-col gap-6 pb-24">
      <section aria-label={messages.Tempo} className="flex flex-col items-center gap-3">
        <div className="flex items-center gap-6">
          <button
            type="button"
            aria-label={messages.Slower}
            className="flex size-12 items-center justify-center rounded-full bg-ios-fill text-ios-title2 font-semibold text-ios-tint outline-none focus-visible:ring-2 focus-visible:ring-ios-tint/50 active:opacity-60"
            onClick={function slowDown() {
              setBpm(clampBpm(bpm - 1));
            }}
          >
            −
          </button>
          <div className="flex flex-col items-center">
            <Text className="text-ios-large-title font-bold text-ios-label tabular-nums">
              {bpm}
            </Text>
            <Text className="text-ios-footnote text-ios-secondary-label">
              BPM · {tempoMarking(bpm)}
            </Text>
          </div>
          <button
            type="button"
            aria-label={messages.Faster}
            className="flex size-12 items-center justify-center rounded-full bg-ios-fill text-ios-title2 font-semibold text-ios-tint outline-none focus-visible:ring-2 focus-visible:ring-ios-tint/50 active:opacity-60"
            onClick={function speedUp() {
              setBpm(clampBpm(bpm + 1));
            }}
          >
            +
          </button>
        </div>
        <MetronomeBeatIndicator
          accents={accents}
          currentBeat={currentBeat}
          label={
            currentBeat === null
              ? messages.Beats
              : formatMessage(messages["Beat {beat} of {total}"], {
                  beat: currentBeat + 1,
                  total: accents.length,
                })
          }
        />
        <button
          type="button"
          aria-label={messages["Tap Tempo"]}
          className={iosChipButtonClassName}
          onClick={function tap() {
            const now = performance.now();
            tapsRef.current = [...tapsRef.current, now].slice(-8);
            const tapped = tapTempo(tapsRef.current);
            if (tapped !== null) setBpm(tapped);
          }}
        >
          {messages.Tap}
        </button>
      </section>
      <IosListSection
        className="px-0"
        footer={messages["Tap in time, at least twice, to set the tempo."]}
      >
        <ToolSliderRow
          label={messages.Tempo}
          min={minimumBpm}
          max={maximumBpm}
          value={bpm}
          formatValue={formatBpm}
          onChange={setBpm}
        />
      </IosListSection>
      <IosListSection className="px-0">
        <ToolSelectRow
          label={messages["Time Signature"]}
          value={timeSignature}
          options={timeSignatures.map(function createOption(value) {
            return { label: value, value };
          })}
          onChange={function changeSignature(value) {
            setTimeSignature(value);
            restartBar();
          }}
        />
        <ToolSelectRow
          label={messages.Subdivision}
          value={String(subdivision)}
          options={subdivisions.map(function createOption(value) {
            return { label: messages[subdivisionLabelKeys[value]], value: String(value) };
          })}
          onChange={function changeSubdivision(value) {
            const next = subdivisions.find(function matches(option) {
              return String(option) === value;
            });
            if (next !== undefined) {
              setSubdivision(next);
              restartBar();
            }
          }}
        />
        <IosSwitchRow
          label={messages["Accent First Beat"]}
          checked={accentFirstBeat}
          onCheckedChange={setAccentFirstBeat}
        />
        <ToolSelectRow
          label={messages.Sound}
          value={sound}
          options={metronomeSounds.map(function createOption(value) {
            return { label: messages[soundLabelKeys[value]], value };
          })}
          onChange={setSound}
        />
        <ToolSliderRow
          label={messages.Volume}
          min={0}
          max={1}
          step={0.01}
          value={volume}
          formatValue={formatPercent}
          onChange={setVolume}
        />
      </IosListSection>
      <FloatingActionButton
        label={isRunning ? messages.Stop : messages.Start}
        onClick={function toggle() {
          if (isRunning) stop();
          else start();
        }}
      />
    </div>
  );
}
