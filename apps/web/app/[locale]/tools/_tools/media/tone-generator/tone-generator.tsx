"use client";
import type * as React from "react";

import { Text } from "@workspace/ui/components/text";
import { useEffect, useRef, useState } from "react";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { ToneEngine } from "./tone-engine";
import type { ToneGeneratorMessageKey } from "./tone-generator-messages";
import type { DtmfKey, SweepScale, ToneChannel, ToneWaveform } from "./tone-signals";

import { IosListSection } from "../../../../../../components/ios/ios-list-section";
import { IosSegmentedControl } from "../../../../../../components/ios/ios-segmented-control";
import { IosSwitchRow } from "../../../../../../components/ios/ios-switch-row";
import { formatMessage } from "../../../../../../components/tools/tool-messages";
import { ToolNumberRow } from "../../../../../../components/tools/tool-number-row";
import { ToolSliderRow } from "../../../../../../components/tools/tool-slider-row";
import { ToolTextInputRow } from "../../../../../../components/tools/tool-text-input-row";
import { downloadBlob } from "../../../../../../lib/download-blob";
import { FloatingActionButton } from "../shared/floating-action-button";
import { ListActionRow } from "../shared/list-action-row";
import { encodeWav } from "../shared/wav";
import { DtmfKeypad } from "./dtmf-keypad";
import { createToneEngine, volumeToGain } from "./tone-engine";
import { ToneFrequencyControls } from "./tone-frequency-controls";
import {
  maximumFrequency,
  minimumFrequency,
  parseDtmfSequence,
  renderBinaural,
  renderDtmf,
  renderSweep,
  renderTone,
  toneWaveforms,
} from "./tone-signals";

interface ToneGeneratorProps {
  readonly messages: ToolMessages<ToneGeneratorMessageKey>;
}

type ToneMode = "tone" | "sweep" | "binaural" | "dtmf";

const waveformLabelKeys = {
  sawtooth: "Sawtooth",
  sine: "Sine",
  square: "Square",
  triangle: "Triangle",
} as const satisfies Record<ToneWaveform, ToneGeneratorMessageKey>;

const binauralPresets = [
  { beat: 2, label: "Delta · deep sleep" },
  { beat: 6, label: "Theta · meditation" },
  { beat: 10, label: "Alpha · relaxed focus" },
  { beat: 20, label: "Beta · alertness" },
] as const satisfies readonly { readonly beat: number; readonly label: ToneGeneratorMessageKey }[];

const exportSampleRate = 48_000;

function formatPercent(value: number) {
  return `${Math.round(value * 100)}%`;
}

function formatSeconds(value: number) {
  return `${value} s`;
}

function formatMilliseconds(value: number) {
  return `${Math.round(value * 1000)} ms`;
}

function formatHertz(value: number) {
  return `${value} Hz`;
}

function clampFrequency(value: number) {
  return Math.min(maximumFrequency, Math.max(minimumFrequency, value));
}

export function ToneGenerator({ messages }: ToneGeneratorProps): React.JSX.Element {
  const engineRef = useRef<ToneEngine | null>(null);
  const finishTimerRef = useRef(0);
  const [mode, setMode] = useState<ToneMode>("tone");
  const [isPlaying, setIsPlaying] = useState(false);
  const [volume, setVolume] = useState(0.2);
  const [frequency, setFrequency] = useState(440);
  const [waveform, setWaveform] = useState<ToneWaveform>("sine");
  const [channel, setChannel] = useState<ToneChannel>("both");
  const [sweepStart, setSweepStart] = useState(20);
  const [sweepEnd, setSweepEnd] = useState(20_000);
  const [sweepSeconds, setSweepSeconds] = useState(10);
  const [sweepScale, setSweepScale] = useState<SweepScale>("logarithmic");
  const [sweepLoop, setSweepLoop] = useState(false);
  const [binauralBase, setBinauralBase] = useState(200);
  const [binauralBeat, setBinauralBeat] = useState(10);
  const [phoneNumber, setPhoneNumber] = useState("");
  const [dtmfToneSeconds, setDtmfToneSeconds] = useState(0.15);
  const [dtmfGapSeconds, setDtmfGapSeconds] = useState(0.1);
  const [exportSeconds, setExportSeconds] = useState(5);

  useEffect(function closeEngineWhenHidden() {
    return function closeEngine() {
      window.clearTimeout(finishTimerRef.current);
      engineRef.current?.close();
      engineRef.current = null;
      setIsPlaying(false);
    };
  }, []);

  useEffect(
    function applyVolume() {
      engineRef.current?.setVolume(volume);
    },
    [volume],
  );

  useEffect(
    function glideTone() {
      if (isPlaying && mode === "tone")
        engineRef.current?.updateTone({ channel, frequency, waveform });
    },
    [channel, frequency, isPlaying, mode, waveform],
  );

  function getEngine() {
    const engine = engineRef.current ?? createToneEngine();
    if (engineRef.current !== engine) {
      engine.setVolume(volume);
      engineRef.current = engine;
    }
    return engine;
  }

  function restartBinaural(beat: number) {
    getEngine().startBinaural(binauralBase, beat);
  }

  function pressDtmfKey(key: DtmfKey) {
    getEngine().playDtmfKey(key);
  }

  function stop() {
    window.clearTimeout(finishTimerRef.current);
    engineRef.current?.stop();
    setIsPlaying(false);
  }

  function finishAfter(seconds: number) {
    window.clearTimeout(finishTimerRef.current);
    finishTimerRef.current = window.setTimeout(
      function markStopped() {
        setIsPlaying(false);
      },
      seconds * 1000 + 100,
    );
  }

  function play() {
    const engine = getEngine();
    setIsPlaying(true);
    switch (mode) {
      case "tone":
        engine.startTone({ channel, frequency, waveform });
        break;
      case "sweep": {
        const seconds = engine.startSweep({
          channel,
          end: sweepEnd,
          loop: sweepLoop,
          scale: sweepScale,
          seconds: sweepSeconds,
          start: sweepStart,
          waveform,
        });
        if (!sweepLoop) finishAfter(seconds);
        break;
      }
      case "binaural":
        engine.startBinaural(binauralBase, binauralBeat);
        break;
      case "dtmf":
        finishAfter(
          engine.playDtmfSequence(parseDtmfSequence(phoneNumber), dtmfToneSeconds, dtmfGapSeconds),
        );
        break;
    }
  }

  function downloadWav() {
    const options = {
      sampleRate: exportSampleRate,
      seconds: exportSeconds,
      volume: volumeToGain(volume),
    };
    const clip =
      mode === "tone"
        ? renderTone({ ...options, channel, frequency, waveform })
        : mode === "sweep"
          ? renderSweep({
              ...options,
              channel,
              end: sweepEnd,
              scale: sweepScale,
              seconds: sweepSeconds,
              start: sweepStart,
              waveform,
            })
          : mode === "binaural"
            ? renderBinaural({ ...options, base: binauralBase, beat: binauralBeat })
            : renderDtmf({
                gapSeconds: dtmfGapSeconds,
                keys: parseDtmfSequence(phoneNumber),
                sampleRate: exportSampleRate,
                toneSeconds: dtmfToneSeconds,
                volume: Math.max(0.5, volumeToGain(volume)),
              });
    const name =
      mode === "tone"
        ? `tone-${Math.round(frequency)}hz-${waveform}`
        : mode === "sweep"
          ? `sweep-${sweepStart}-${sweepEnd}hz`
          : mode === "binaural"
            ? `binaural-${binauralBase}hz-${binauralBeat}hz`
            : `dtmf-${parseDtmfSequence(phoneNumber).join("") || "tones"}`;
    downloadBlob(encodeWav(clip, 16), `${name.replaceAll(/[^\w.-]/gu, "_")}.wav`);
  }

  const waveformControl = (
    <IosSegmentedControl
      className="mx-4"
      label={messages.Waveform}
      value={waveform}
      options={toneWaveforms.map(function createOption(value) {
        return { label: messages[waveformLabelKeys[value]], value };
      })}
      onChange={setWaveform}
    />
  );
  const channelControl = (
    <IosSegmentedControl
      className="mx-4"
      label={messages.Ears}
      value={channel}
      options={[
        { label: messages.Both, value: "both" },
        { label: messages.Left, value: "left" },
        { label: messages.Right, value: "right" },
      ]}
      onChange={setChannel}
    />
  );
  const usesExportLength = mode === "tone" || mode === "binaural";
  const canPlay = mode !== "dtmf" || parseDtmfSequence(phoneNumber).length > 0;

  return (
    <div className="flex flex-col gap-6 pb-24">
      <IosSegmentedControl
        className="mx-4"
        label={messages.Mode}
        value={mode}
        options={[
          { label: messages.Tone, value: "tone" },
          { label: messages.Sweep, value: "sweep" },
          { label: messages.Binaural, value: "binaural" },
          { label: messages.DTMF, value: "dtmf" },
        ]}
        onChange={function changeMode(nextMode) {
          stop();
          setMode(nextMode);
        }}
      />
      {mode === "tone" ? (
        <>
          <ToneFrequencyControls
            frequency={frequency}
            messages={messages}
            onChange={setFrequency}
          />
          {waveformControl}
          {channelControl}
        </>
      ) : null}
      {mode === "sweep" ? (
        <>
          <IosListSection className="px-0">
            <ToolNumberRow
              label={messages["Start Frequency"]}
              min={minimumFrequency}
              max={maximumFrequency}
              unit="Hz"
              value={sweepStart}
              onChange={function changeStart(value) {
                if (Number.isFinite(value)) setSweepStart(clampFrequency(value));
              }}
            />
            <ToolNumberRow
              label={messages["End Frequency"]}
              min={minimumFrequency}
              max={maximumFrequency}
              unit="Hz"
              value={sweepEnd}
              onChange={function changeEnd(value) {
                if (Number.isFinite(value)) setSweepEnd(clampFrequency(value));
              }}
            />
            <ToolSliderRow
              label={messages.Duration}
              min={1}
              max={60}
              value={sweepSeconds}
              formatValue={formatSeconds}
              onChange={setSweepSeconds}
            />
            <IosSwitchRow
              label={messages.Loop}
              checked={sweepLoop}
              onCheckedChange={setSweepLoop}
            />
          </IosListSection>
          <IosSegmentedControl
            className="mx-4"
            label={messages.Scale}
            value={sweepScale}
            options={[
              { label: messages.Linear, value: "linear" },
              { label: messages.Logarithmic, value: "logarithmic" },
            ]}
            onChange={setSweepScale}
          />
          {waveformControl}
          {channelControl}
        </>
      ) : null}
      {mode === "binaural" ? (
        <>
          <IosListSection
            className="px-0"
            footer={formatMessage(messages["Left ear {left} Hz · right ear {right} Hz"], {
              left: binauralBase,
              right: binauralBase + binauralBeat,
            })}
          >
            <ToolSliderRow
              label={messages["Base Frequency"]}
              min={50}
              max={1000}
              value={binauralBase}
              formatValue={formatHertz}
              onChange={setBinauralBase}
            />
            <ToolSliderRow
              label={messages["Beat Frequency"]}
              min={0.5}
              max={40}
              step={0.5}
              value={binauralBeat}
              formatValue={formatHertz}
              onChange={setBinauralBeat}
            />
          </IosListSection>
          <IosListSection
            className="px-0"
            header={messages.Presets}
            footer={messages["Use headphones: each ear needs its own tone for the beat to appear."]}
          >
            {binauralPresets.map(function renderPreset(preset) {
              return (
                <ListActionRow
                  key={preset.label}
                  label={`${messages[preset.label]} (${preset.beat} Hz)`}
                  onClick={function applyPreset() {
                    setBinauralBeat(preset.beat);
                    if (isPlaying) restartBinaural(preset.beat);
                  }}
                />
              );
            })}
          </IosListSection>
        </>
      ) : null}
      {mode === "dtmf" ? (
        <>
          <DtmfKeypad
            label={messages.Keypad}
            onPress={function pressKey(key: DtmfKey) {
              pressDtmfKey(key);
              setPhoneNumber(function appendKey(current) {
                return `${current}${key}`.slice(-64);
              });
            }}
            onRelease={function releaseKey() {
              stop();
            }}
          />
          <IosListSection className="px-0">
            <ToolTextInputRow
              label={messages["Phone Number"]}
              type="tel"
              placeholder={messages["Type a number to dial"]}
              value={phoneNumber}
              onChange={setPhoneNumber}
            />
            <ToolSliderRow
              label={messages["Tone Length"]}
              min={0.05}
              max={1}
              step={0.01}
              value={dtmfToneSeconds}
              formatValue={formatMilliseconds}
              onChange={setDtmfToneSeconds}
            />
            <ToolSliderRow
              label={messages["Gap Length"]}
              min={0.02}
              max={1}
              step={0.01}
              value={dtmfGapSeconds}
              formatValue={formatMilliseconds}
              onChange={setDtmfGapSeconds}
            />
          </IosListSection>
        </>
      ) : null}
      <IosListSection
        className="px-0"
        footer={
          messages[
            "Starts quietly. Raise the volume slowly: loud tones, especially high ones, can damage hearing and speakers."
          ]
        }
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
      </IosListSection>
      <IosListSection className="px-0" header={messages.Export}>
        {usesExportLength ? (
          <ToolSliderRow
            label={messages["Export Length"]}
            min={1}
            max={60}
            value={exportSeconds}
            formatValue={formatSeconds}
            onChange={setExportSeconds}
          />
        ) : null}
        <ListActionRow label={messages["Download WAV"]} disabled={!canPlay} onClick={downloadWav} />
      </IosListSection>
      <Text className="sr-only" aria-live="polite">
        {isPlaying ? messages.Play : messages.Stop}
      </Text>
      <FloatingActionButton
        disabled={!canPlay}
        label={
          isPlaying ? messages.Stop : mode === "dtmf" ? messages["Play Number"] : messages.Play
        }
        onClick={function togglePlayback() {
          if (isPlaying) stop();
          else play();
        }}
      />
    </div>
  );
}
