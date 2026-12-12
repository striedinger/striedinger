"use client";
import type * as React from "react";

import { Text } from "@workspace/ui/components/text";
import { useEffect, useRef, useState } from "react";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { NoiseColor } from "./noise-colors";
import type { NoiseGeneratorMessageKey } from "./noise-generator-messages";

import { IosListSection } from "../../../../../../components/ios/ios-list-section";
import { IosSegmentedControl } from "../../../../../../components/ios/ios-segmented-control";
import { formatMessage } from "../../../../../../components/tools/tool-messages";
import { ToolSelectRow } from "../../../../../../components/tools/tool-select-row";
import { ToolSliderRow } from "../../../../../../components/tools/tool-slider-row";
import { consumeResult } from "../../../../../../lib/consume-result";
import { downloadBlob } from "../../../../../../lib/download-blob";
import { FloatingActionButton } from "../shared/floating-action-button";
import { formatTime } from "../shared/format-time";
import { ListActionRow } from "../shared/list-action-row";
import { encodeWav } from "../shared/wav";
import { generateLoopableNoise, noiseColors, warmthToCutoff } from "./noise-colors";

interface NoiseGeneratorProps {
  readonly messages: ToolMessages<NoiseGeneratorMessageKey>;
}

interface NoisePlayback {
  readonly context: AudioContext;
  readonly filter: BiquadFilterNode;
  readonly gain: GainNode;
  readonly source: AudioBufferSourceNode;
}

const colorLabelKeys = {
  blue: "Blue",
  brown: "Brown",
  pink: "Pink",
  violet: "Violet",
  white: "White",
} as const satisfies Record<NoiseColor, NoiseGeneratorMessageKey>;

const colorDescriptionKeys = {
  blue: "Bright and hissy, like a spray of water.",
  brown: "Deep and rumbling, like a waterfall or distant thunder.",
  pink: "Softer highs, like steady rain. Often used for sleep and focus.",
  violet: "The brightest, like a high hiss. Useful for testing tweeters.",
  white: "Equal energy at every frequency, like radio static.",
} as const satisfies Record<NoiseColor, NoiseGeneratorMessageKey>;

const timerMinutes = [0, 5, 10, 15, 30, 45, 60, 90, 120] as const;
const loopSeconds = 12;
const fadeOutSeconds = 10;
const exportSampleRate = 44_100;

function volumeToGain(volume: number) {
  return volume ** 2;
}

function formatPercent(value: number) {
  return `${Math.round(value * 100)}%`;
}

function formatSeconds(value: number) {
  return `${value} s`;
}

function createStereoNoise(
  color: NoiseColor,
  sampleRate: number,
  seconds: number,
  fadeSeconds: number,
) {
  const length = Math.round(seconds * sampleRate);
  const fadeLength = Math.round(fadeSeconds * sampleRate);
  return [
    generateLoopableNoise(color, length, fadeLength),
    generateLoopableNoise(color, length, fadeLength),
  ];
}

function release<PlaybackType extends NoisePlayback>(playback: Readonly<PlaybackType> | null) {
  if (!playback) return;
  const now = playback.context.currentTime;
  playback.gain.gain.cancelScheduledValues(now);
  playback.gain.gain.setValueAtTime(playback.gain.gain.value, now);
  playback.gain.gain.linearRampToValueAtTime(0, now + 0.15);
  window.setTimeout(function closeContext() {
    void playback.context.close();
  }, 250);
}

export function NoiseGenerator({ messages }: NoiseGeneratorProps): React.JSX.Element {
  const [color, setColor] = useState<NoiseColor>("pink");
  const [volume, setVolume] = useState(0.4);
  const [warmth, setWarmth] = useState(0.2);
  const [timer, setTimer] = useState(0);
  const [remaining, setRemaining] = useState<number | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [exportSeconds, setExportSeconds] = useState(30);
  const playbackRef = useRef<NoisePlayback | null>(null);
  const timerRef = useRef(0);

  function stop() {
    window.clearInterval(timerRef.current);
    release(playbackRef.current);
    playbackRef.current = null;
    setIsPlaying(false);
    setRemaining(null);
  }

  useEffect(function stopWhenHidden() {
    return function stopNoise() {
      window.clearInterval(timerRef.current);
      const playback = playbackRef.current;
      playbackRef.current = null;
      if (playback) void playback.context.close();
      setIsPlaying(false);
      setRemaining(null);
    };
  }, []);

  useEffect(
    function applyLevels() {
      const playback = playbackRef.current;
      if (!playback) return;
      const now = playback.context.currentTime;
      playback.filter.frequency.setTargetAtTime(warmthToCutoff(warmth), now, 0.05);
      if (remaining === null || remaining > fadeOutSeconds) {
        playback.gain.gain.setTargetAtTime(volumeToGain(volume), now, 0.05);
      }
    },
    [remaining, volume, warmth],
  );

  function start(nextColor: NoiseColor, minutes: number) {
    window.clearInterval(timerRef.current);
    release(playbackRef.current);
    const context = new AudioContext();
    const buffer = context.createBuffer(
      2,
      Math.round(loopSeconds * context.sampleRate),
      context.sampleRate,
    );
    for (const [index, channel] of createStereoNoise(
      nextColor,
      context.sampleRate,
      loopSeconds,
      0.5,
    ).entries()) {
      buffer.copyToChannel(channel, index);
    }
    const source = context.createBufferSource();
    source.buffer = buffer;
    source.loop = true;
    const filter = context.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.value = warmthToCutoff(warmth);
    const gain = context.createGain();
    gain.gain.setValueAtTime(0, context.currentTime);
    gain.gain.linearRampToValueAtTime(volumeToGain(volume), context.currentTime + 0.5);
    source.connect(filter).connect(gain).connect(context.destination);
    source.start();
    const playback = { context, filter, gain, source };
    playbackRef.current = playback;
    setIsPlaying(true);
    if (minutes > 0) {
      const endsAt = context.currentTime + minutes * 60;
      gain.gain.setValueAtTime(volumeToGain(volume), endsAt - fadeOutSeconds);
      gain.gain.linearRampToValueAtTime(0, endsAt);
      setRemaining(minutes * 60);
      timerRef.current = window.setInterval(function countDown() {
        const left = endsAt - context.currentTime;
        if (left <= 0) stop();
        else setRemaining(left);
      }, 1000);
    } else {
      setRemaining(null);
    }
  }

  function downloadSnippet() {
    void consumeResult(renderSnippet(), function save(blob) {
      downloadBlob(blob, `${color}-noise-${exportSeconds}s.wav`);
    });
  }

  async function renderSnippet() {
    const channels = createStereoNoise(color, exportSampleRate, exportSeconds, 0.5);
    const context = new OfflineAudioContext(2, channels[0]?.length ?? 1, exportSampleRate);
    const buffer = context.createBuffer(2, channels[0]?.length ?? 1, exportSampleRate);
    for (const [index, channel] of channels.entries()) {
      buffer.copyToChannel(channel, index);
    }
    const source = context.createBufferSource();
    source.buffer = buffer;
    const filter = context.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.value = warmthToCutoff(warmth);
    const gain = context.createGain();
    gain.gain.value = Math.max(0.25, volumeToGain(volume));
    source.connect(filter).connect(gain).connect(context.destination);
    source.start();
    const rendered = await context.startRendering();
    return encodeWav(
      {
        channels: [rendered.getChannelData(0), rendered.getChannelData(1)],
        sampleRate: exportSampleRate,
      },
      16,
    );
  }

  return (
    <div className="flex flex-col gap-6 pb-24">
      <section aria-label={messages["Noise Color"]} className="flex flex-col gap-2">
        <IosSegmentedControl
          className="mx-4"
          label={messages["Noise Color"]}
          value={color}
          options={noiseColors.map(function createOption(value) {
            return { label: messages[colorLabelKeys[value]], value };
          })}
          onChange={function changeColor(nextColor) {
            setColor(nextColor);
            if (isPlaying) start(nextColor, 0);
          }}
        />
        <Text className="px-5 text-ios-footnote text-ios-secondary-label">
          {messages[colorDescriptionKeys[color]]}
        </Text>
      </section>
      <IosListSection
        className="px-0"
        footer={messages["Softens the highs with a low-pass filter."]}
      >
        <ToolSliderRow
          label={messages.Volume}
          min={0}
          max={1}
          step={0.01}
          value={volume}
          formatValue={formatPercent}
          onChange={setVolume}
        />
        <ToolSliderRow
          label={messages.Warmth}
          min={0}
          max={1}
          step={0.01}
          value={warmth}
          formatValue={formatPercent}
          onChange={setWarmth}
        />
      </IosListSection>
      <IosListSection
        className="px-0"
        footer={messages["Fades out gently over the last 10 seconds."]}
      >
        <ToolSelectRow
          label={messages["Sleep Timer"]}
          value={String(timer)}
          options={timerMinutes.map(function createOption(minutes) {
            return {
              label:
                minutes === 0
                  ? messages.Off
                  : formatMessage(messages["{minutes} min"], { minutes }),
              value: String(minutes),
            };
          })}
          onChange={function changeTimer(value) {
            const minutes = Number(value);
            setTimer(minutes);
            if (isPlaying) start(color, minutes);
          }}
        />
      </IosListSection>
      {remaining === null ? null : (
        <Text
          aria-live="polite"
          className="px-4 text-center text-ios-title2 font-semibold text-ios-label tabular-nums"
        >
          {formatMessage(messages["{time} left"], { time: formatTime(remaining, false) })}
        </Text>
      )}
      <IosListSection className="px-0" header={messages.Export}>
        <ToolSliderRow
          label={messages["Export Length"]}
          min={5}
          max={300}
          step={5}
          value={exportSeconds}
          formatValue={formatSeconds}
          onChange={setExportSeconds}
        />
        <ListActionRow label={messages["Download WAV"]} onClick={downloadSnippet} />
      </IosListSection>
      <FloatingActionButton
        label={isPlaying ? messages.Stop : messages.Play}
        onClick={function togglePlayback() {
          if (isPlaying) stop();
          else start(color, timer);
        }}
      />
    </div>
  );
}
