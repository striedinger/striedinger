"use client";
import type * as React from "react";

import { useState } from "react";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { AudioEditorMessageKey } from "./audio-editor-messages";
import type {
  AudioOperation,
  AudioOperationKind,
  ChannelMode,
  FadeCurve,
} from "./audio-operations";

import { IosListSection } from "../../../../../../components/ios/ios-list-section";
import { ToolSelectRow } from "../../../../../../components/tools/tool-select-row";
import { ToolSliderRow } from "../../../../../../components/tools/tool-slider-row";
import { ListActionRow } from "../shared/list-action-row";
import { channelModes, fadeCurves } from "./audio-operations";

interface AudioEffectSectionProps {
  readonly disabled: boolean;
  readonly messages: ToolMessages<AudioEditorMessageKey>;
  readonly onApply: (operation: AudioOperation, label: string) => void;
}

const effectKinds = [
  "trim",
  "cut",
  "gain",
  "fade-in",
  "fade-out",
  "normalize",
  "reverse",
  "speed",
  "tempo",
  "pitch",
  "remove-silence",
  "channels",
] as const satisfies readonly AudioOperationKind[];

const effectLabelKeys = {
  channels: "Channels",
  cut: "Delete Selection",
  "fade-in": "Fade In",
  "fade-out": "Fade Out",
  gain: "Volume",
  normalize: "Normalize",
  pitch: "Pitch",
  "remove-silence": "Remove Silence",
  reverse: "Reverse",
  speed: "Speed",
  tempo: "Tempo",
  trim: "Trim to Selection",
} as const satisfies Record<AudioOperationKind, AudioEditorMessageKey>;

const curveLabelKeys = {
  exponential: "Exponential",
  linear: "Linear",
  logarithmic: "Logarithmic",
  "s-curve": "S-Curve",
} as const satisfies Record<FadeCurve, AudioEditorMessageKey>;

const channelLabelKeys = {
  left: "Left Only",
  mono: "Mono",
  right: "Right Only",
  stereo: "Stereo",
  swap: "Swap Left and Right",
} as const satisfies Record<ChannelMode, AudioEditorMessageKey>;

function formatDecibels(value: number) {
  return `${value > 0 ? "+" : ""}${value.toFixed(1)} dB`;
}

function formatFactor(value: number) {
  return `${value.toFixed(2)}×`;
}

function formatSeconds(value: number) {
  return `${value.toFixed(2)} s`;
}

function formatPeak(value: number) {
  return `${value.toFixed(1)} dBFS`;
}

function formatSemitones(value: number) {
  return `${value > 0 ? "+" : ""}${value}`;
}

function formatThreshold(value: number) {
  return `${value} dB`;
}

export function AudioEffectSection({
  disabled,
  messages,
  onApply,
}: AudioEffectSectionProps): React.JSX.Element {
  const [kind, setKind] = useState<AudioOperationKind>("gain");
  const [gain, setGain] = useState(3);
  const [fadeSeconds, setFadeSeconds] = useState(1);
  const [curve, setCurve] = useState<FadeCurve>("linear");
  const [peakDecibels, setPeakDecibels] = useState(-1);
  const [speed, setSpeed] = useState(1.25);
  const [tempo, setTempo] = useState(1.25);
  const [semitones, setSemitones] = useState(2);
  const [threshold, setThreshold] = useState(-45);
  const [minimumSilence, setMinimumSilence] = useState(0.6);
  const [padding, setPadding] = useState(0.15);
  const [channelMode, setChannelMode] = useState<ChannelMode>("mono");

  function createOperation(): AudioOperation {
    switch (kind) {
      case "trim":
      case "cut":
      case "reverse":
        return { kind };
      case "gain":
        return { decibels: gain, kind };
      case "fade-in":
      case "fade-out":
        return { curve, kind, seconds: fadeSeconds };
      case "normalize":
        return { kind, peakDecibels };
      case "speed":
        return { factor: speed, kind };
      case "tempo":
        return { factor: tempo, kind };
      case "pitch":
        return { kind, semitones };
      case "remove-silence":
        return {
          kind,
          minimumSeconds: minimumSilence,
          paddingSeconds: padding,
          thresholdDecibels: threshold,
        };
      case "channels":
        return { kind, mode: channelMode };
      default:
        throw new RangeError("Unexpected kind");
    }
  }

  function describeOperation(operation: AudioOperation) {
    const name = messages[effectLabelKeys[operation.kind]];
    switch (operation.kind) {
      case "gain":
        return `${name} ${formatDecibels(operation.decibels)}`;
      case "fade-in":
      case "fade-out":
        return `${name} ${formatSeconds(operation.seconds)}`;
      case "normalize":
        return `${name} ${formatDecibels(operation.peakDecibels)}`;
      case "speed":
      case "tempo":
        return `${name} ${formatFactor(operation.factor)}`;
      case "pitch":
        return `${name} ${operation.semitones > 0 ? "+" : ""}${operation.semitones}`;
      case "channels":
        return `${name}: ${messages[channelLabelKeys[operation.mode]]}`;
      case "trim":
      case "cut":
      case "reverse":
      case "remove-silence":
        return name;
      default:
        throw new RangeError("Unexpected kind");
    }
  }

  const footer =
    kind === "speed"
      ? messages["Speed changes pitch too, like a tape played faster or slower."]
      : kind === "tempo"
        ? messages["Tempo changes speed but keeps the pitch."]
        : kind === "pitch"
          ? messages["Pitch changes in semitones and keeps the length."]
          : kind === "remove-silence"
            ? messages[
                "Quieter stretches longer than the minimum are cut, keeping the padding on each side."
              ]
            : kind === "channels"
              ? messages["Channel changes apply to the whole file."]
              : messages[
                  "Edits apply to the selection, or to everything when all of it is selected."
                ];

  return (
    <IosListSection className="px-0" header={messages.Edit} footer={footer}>
      <ToolSelectRow
        label={messages.Effect}
        value={kind}
        options={effectKinds.map(function createOption(value) {
          return { label: messages[effectLabelKeys[value]], value };
        })}
        onChange={setKind}
      />
      {kind === "gain" ? (
        <ToolSliderRow
          label={messages.Gain}
          min={-24}
          max={24}
          step={0.5}
          value={gain}
          formatValue={formatDecibels}
          onChange={setGain}
        />
      ) : null}
      {kind === "fade-in" || kind === "fade-out" ? (
        <>
          <ToolSliderRow
            label={messages.Length}
            min={0.1}
            max={10}
            step={0.1}
            value={fadeSeconds}
            formatValue={formatSeconds}
            onChange={setFadeSeconds}
          />
          <ToolSelectRow
            label={messages.Curve}
            value={curve}
            options={fadeCurves.map(function createOption(value) {
              return { label: messages[curveLabelKeys[value]], value };
            })}
            onChange={setCurve}
          />
        </>
      ) : null}
      {kind === "normalize" ? (
        <ToolSliderRow
          label={messages["Peak Level"]}
          min={-12}
          max={0}
          step={0.1}
          value={peakDecibels}
          formatValue={formatPeak}
          onChange={setPeakDecibels}
        />
      ) : null}
      {kind === "speed" ? (
        <ToolSliderRow
          label={messages.Speed}
          min={0.25}
          max={4}
          step={0.05}
          value={speed}
          formatValue={formatFactor}
          onChange={setSpeed}
        />
      ) : null}
      {kind === "tempo" ? (
        <ToolSliderRow
          label={messages.Tempo}
          min={0.5}
          max={2}
          step={0.05}
          value={tempo}
          formatValue={formatFactor}
          onChange={setTempo}
        />
      ) : null}
      {kind === "pitch" ? (
        <ToolSliderRow
          label={messages.Semitones}
          min={-12}
          max={12}
          step={1}
          value={semitones}
          formatValue={formatSemitones}
          onChange={setSemitones}
        />
      ) : null}
      {kind === "remove-silence" ? (
        <>
          <ToolSliderRow
            label={messages.Threshold}
            min={-70}
            max={-20}
            step={1}
            value={threshold}
            formatValue={formatThreshold}
            onChange={setThreshold}
          />
          <ToolSliderRow
            label={messages["Minimum Silence"]}
            min={0.1}
            max={5}
            step={0.1}
            value={minimumSilence}
            formatValue={formatSeconds}
            onChange={setMinimumSilence}
          />
          <ToolSliderRow
            label={messages.Padding}
            min={0}
            max={1}
            step={0.05}
            value={padding}
            formatValue={formatSeconds}
            onChange={setPadding}
          />
        </>
      ) : null}
      {kind === "channels" ? (
        <ToolSelectRow
          label={messages.Channels}
          value={channelMode}
          options={channelModes.map(function createOption(value) {
            return { label: messages[channelLabelKeys[value]], value };
          })}
          onChange={setChannelMode}
        />
      ) : null}
      <ListActionRow
        disabled={disabled}
        label={messages.Apply}
        onClick={function applyEffect() {
          const operation = createOperation();
          onApply(operation, describeOperation(operation));
        }}
      />
    </IosListSection>
  );
}
