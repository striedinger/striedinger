"use client";

import { PauseFillIcon } from "@workspace/icons/pause-fill-icon";
import { PlayFillIcon } from "@workspace/icons/play-fill-icon";
import { cn } from "@workspace/ui/lib/utils";
import { useEffect, useRef, useState } from "react";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { TextEncoderMessageKey } from "./text-encoder-messages";

import { iosChipButtonClassName } from "../../../../../../components/ios/ios-button-styles";
import { IosListSection } from "../../../../../../components/ios/ios-list-section";
import { formatMessage } from "../../../../../../components/tools/tool-messages";
import { ToolSliderRow } from "../../../../../../components/tools/tool-slider-row";
import { scheduleMorseTones } from "./morse-code";

interface MorsePlayerProps {
  messages: ToolMessages<TextEncoderMessageKey>;
  /** Dots, dashes, spaces between letters, and slashes between words. */
  morse: string;
}

const rampSeconds = 0.005;

function formatPitch(value: number) {
  return `${value} Hz`;
}

/** Plays Morse code as sine tones through Web Audio at a chosen speed and pitch. */
export function MorsePlayer({ messages, morse }: MorsePlayerProps) {
  const [wordsPerMinute, setWordsPerMinute] = useState(18);
  const [frequency, setFrequency] = useState(650);
  const [isPlaying, setIsPlaying] = useState(false);
  const contextRef = useRef<AudioContext | null>(null);
  const endTimeoutRef = useRef<number | undefined>(undefined);
  const canPlay = /[.-]/.test(morse);

  function stop() {
    window.clearTimeout(endTimeoutRef.current);
    void contextRef.current?.close();
    contextRef.current = null;
    setIsPlaying(false);
  }

  useEffect(function stopWhenHidden() {
    return function closeAudio() {
      window.clearTimeout(endTimeoutRef.current);
      void contextRef.current?.close();
      contextRef.current = null;
      setIsPlaying(false);
    };
  }, []);

  function play() {
    stop();
    const context = new AudioContext();
    contextRef.current = context;
    const { tones, duration } = scheduleMorseTones(morse, wordsPerMinute);
    const gain = context.createGain();
    gain.gain.value = 0;
    gain.connect(context.destination);
    const oscillator = context.createOscillator();
    oscillator.frequency.value = frequency;
    oscillator.connect(gain);
    const startTime = context.currentTime + 0.05;
    for (const tone of tones) {
      const toneStart = startTime + tone.start;
      gain.gain.setValueAtTime(0, toneStart);
      gain.gain.linearRampToValueAtTime(0.4, toneStart + rampSeconds);
      gain.gain.setValueAtTime(0.4, toneStart + tone.duration - rampSeconds);
      gain.gain.linearRampToValueAtTime(0, toneStart + tone.duration);
    }
    oscillator.start(startTime);
    oscillator.stop(startTime + duration + 0.05);
    setIsPlaying(true);
    endTimeoutRef.current = window.setTimeout(stop, (duration + 0.2) * 1_000);
  }

  return (
    <IosListSection className="px-0" header={messages.Listen}>
      <li className="flex min-h-11 items-center px-4 py-2">
        <button
          type="button"
          disabled={!canPlay}
          className={cn(iosChipButtonClassName, "gap-1.5 [&_svg]:size-3.5")}
          onClick={isPlaying ? stop : play}
        >
          {isPlaying ? <PauseFillIcon aria-hidden="true" /> : <PlayFillIcon aria-hidden="true" />}
          {isPlaying ? messages.Stop : messages.Play}
        </button>
      </li>
      <ToolSliderRow
        label={messages.Speed}
        min={5}
        max={40}
        value={wordsPerMinute}
        formatValue={function formatSpeed(value) {
          return formatMessage(messages["{count} words per minute"], { count: value });
        }}
        onChange={setWordsPerMinute}
      />
      <ToolSliderRow
        label={messages.Pitch}
        min={400}
        max={1_000}
        step={10}
        value={frequency}
        formatValue={formatPitch}
        onChange={setFrequency}
      />
    </IosListSection>
  );
}
