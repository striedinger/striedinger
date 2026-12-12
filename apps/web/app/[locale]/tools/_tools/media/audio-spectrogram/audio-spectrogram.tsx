"use client";
import type * as React from "react";

import { MusicNoteIcon } from "@workspace/icons/music-note-icon";
import { Text } from "@workspace/ui/components/text";
import { useEffect, useRef, useState } from "react";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { AudioClip } from "../shared/audio-clip";
import type { AudioSpectrogramMessageKey } from "./audio-spectrogram-messages";
import type { Spectrogram } from "./spectrogram-analysis";
import type { SpectrogramSettings } from "./spectrogram-settings";
import type { SpectrogramReply, SpectrogramRequest } from "./spectrogram-worker";

import { IosListSection } from "../../../../../../components/ios/ios-list-section";
import { IosSegmentedControl } from "../../../../../../components/ios/ios-segmented-control";
import { IosValueRow } from "../../../../../../components/ios/ios-value-row";
import { ToolFilePicker } from "../../../../../../components/tools/tool-file-picker";
import { consumeResult } from "../../../../../../lib/consume-result";
import { downloadBlob } from "../../../../../../lib/download-blob";
import { getBaseName } from "../../../../../../lib/tools/file-names";
import { canvasToBlob } from "../../../../../../lib/tools/images";
import { hasText } from "../../../../../../lib/values";
import { getClipDuration, mixToMono } from "../shared/audio-clip";
import { AudioTooLongError, decodeAudioFile, NoAudioError } from "../shared/decode-audio-file";
import { formatTime } from "../shared/format-time";
import { ListActionRow } from "../shared/list-action-row";
import { MediaFileHeader } from "../shared/media-file-header";
import { frequencyToNote } from "../shared/note-names";
import { drawSpectrogram } from "./draw-spectrogram";
import { FrequencyAxis } from "./frequency-axis";
import { LiveSpectrogram } from "./live-spectrogram";
import { positionToFrequency } from "./spectrogram-scale";
import { defaultSpectrogramSettings } from "./spectrogram-settings";
import { SpectrogramSettingsSection } from "./spectrogram-settings-section";

interface AudioSpectrogramProps {
  readonly messages: ToolMessages<AudioSpectrogramMessageKey>;
}

type SpectrogramSource = "file" | "microphone";

const acceptedFiles = "audio/*,video/*,.mkv,.flac,.opus,.ogg";
const maximumColumns = 1600;

function medianPitch(pitches: Readonly<Float32Array>) {
  const voiced = Array.from(pitches)
    .filter(function isVoiced(pitch) {
      return pitch > 0;
    })
    .toSorted(function ascending(first, second) {
      return first - second;
    });
  return voiced[Math.floor(voiced.length / 2)] ?? 0;
}

export function AudioSpectrogram({ messages }: AudioSpectrogramProps): React.JSX.Element {
  const [source, setSource] = useState<SpectrogramSource>("file");
  const [settings, setSettings] = useState<SpectrogramSettings>(defaultSpectrogramSettings);
  const [file, setFile] = useState<File | null>(null);
  const [clip, setClip] = useState<{
    readonly id: number;
    readonly mono: Readonly<Float32Array>;
    readonly original: AudioClip;
  } | null>(null);
  const [result, setResult] = useState<{
    readonly key: string;
    readonly spectrogram: Spectrogram;
  } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isDecoding, setIsDecoding] = useState(false);
  const [pointer, setPointer] = useState<{
    readonly frequency: number;
    readonly time: number;
  } | null>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const workerRef = useRef<Worker | null>(null);
  const requestIdRef = useRef(0);
  const analysisKey = clip ? `${clip.id}:${settings.windowSize}` : "";
  const spectrogram = result?.key === analysisKey ? result.spectrogram : null;

  useEffect(function stopWorkerOnUnmount() {
    return function terminateWorker() {
      workerRef.current?.terminate();
      workerRef.current = null;
    };
  }, []);

  useEffect(
    function analyze(): (() => void) | undefined {
      if (!clip) return undefined;
      workerRef.current ??= new Worker(new URL("./spectrogram-worker.ts", import.meta.url), {
        type: "module",
      });
      const worker = workerRef.current;
      const { id } = clip;
      const key = `${id}:${settings.windowSize}`;
      function handleReply<InputEvent extends MessageEvent<SpectrogramReply>>(
        event: Readonly<InputEvent>,
      ) {
        if (event.data.id !== id) return;
        worker.removeEventListener("message", handleReply);
        if ("error" in event.data) setError(messages["This file could not be read."]);
        else setResult({ key, spectrogram: event.data.spectrogram });
      }
      worker.addEventListener("message", handleReply);
      const request: SpectrogramRequest = {
        id,
        maximumColumns,
        sampleRate: clip.original.sampleRate,
        samples: clip.mono,
        windowSize: settings.windowSize,
      };
      worker.postMessage(request, []);
      return function ignoreStaleReply() {
        worker.removeEventListener("message", handleReply);
      };
    },
    [clip, messages, settings.windowSize],
  );

  useEffect(
    function draw() {
      const canvas = canvasRef.current;
      if (!canvas || !spectrogram) return;
      drawSpectrogram(canvas, spectrogram, {
        colormap: settings.colormap,
        maximumDecibels: 0,
        minimumDecibels: settings.minimumDecibels,
        scale: settings.scale,
        showPitch: settings.showPitch,
      });
    },
    [settings.colormap, settings.minimumDecibels, settings.scale, settings.showPitch, spectrogram],
  );

  async function openFile(files: readonly File[]) {
    const [nextFile] = files;
    if (!nextFile) return;
    setFile(nextFile);
    setClip(null);
    setError(null);
    setIsDecoding(true);
    try {
      const decoded = await decodeAudioFile(nextFile);
      requestIdRef.current += 1;
      setClip({
        id: requestIdRef.current,
        mono: mixToMono(decoded.channels).slice(),
        original: decoded,
      });
    } catch (caught) {
      setError(
        caught instanceof AudioTooLongError
          ? messages["This audio is too long. Choose a file under 20 minutes."]
          : caught instanceof NoAudioError
            ? messages["This file has no audio that can be decoded."]
            : messages["This file could not be read."],
      );
    } finally {
      setIsDecoding(false);
    }
  }

  const sourceControl = (
    <IosSegmentedControl
      className="mx-4"
      label={messages.Source}
      value={source}
      options={[
        { label: messages.File, value: "file" },
        { label: messages.Microphone, value: "microphone" },
      ]}
      onChange={setSource}
    />
  );
  const settingsSection = (
    <SpectrogramSettingsSection messages={messages} settings={settings} onChange={setSettings} />
  );

  if (source === "microphone") {
    return (
      <div className="flex flex-col gap-6 pb-24">
        {sourceControl}
        <LiveSpectrogram messages={messages} settings={settings} />
        {settingsSection}
      </div>
    );
  }

  if (!file) {
    return (
      <div className="flex flex-col gap-4">
        {sourceControl}
        <ToolFilePicker
          accept={acceptedFiles}
          icon={<MusicNoteIcon />}
          labels={{
            choose: messages["Choose Audio"],
            description:
              messages[
                "Open an audio file or a video to draw its spectrogram and follow its pitch."
              ],
            drop: messages["Drop a file to open it"],
            note: messages["Your files stay on this device."],
            title: messages["See the frequencies in a sound"],
          }}
          onFiles={function open(files) {
            void openFile(files);
          }}
        />
      </div>
    );
  }

  const duration = clip ? getClipDuration(clip.original) : 0;
  const nyquist = (clip?.original.sampleRate ?? 48_000) / 2;
  const dominant = spectrogram ? medianPitch(spectrogram.pitches) : 0;
  const dominantNote = frequencyToNote(dominant, settings.referencePitch);
  const pointerNote = pointer ? frequencyToNote(pointer.frequency, settings.referencePitch) : null;

  return (
    <div className="flex flex-col gap-6 pb-10">
      {sourceControl}
      <MediaFileHeader
        accept={acceptedFiles}
        chooseLabel={messages["Choose Another"]}
        file={file}
        detail={clip ? formatTime(duration) : undefined}
        onFiles={function open(files) {
          void openFile(files);
        }}
      />
      {hasText(error) ? (
        <Text role="alert" className="px-4 text-ios-footnote text-ios-red">
          {error}
        </Text>
      ) : null}
      {isDecoding || (clip && !spectrogram && !hasText(error)) ? (
        <Text
          aria-live="polite"
          aria-atomic="true"
          className="px-4 text-ios-body text-ios-secondary-label"
        >
          {isDecoding ? messages["Decoding audio…"] : messages["Analyzing…"]}
        </Text>
      ) : null}
      {clip ? (
        <div className="relative mx-4 overflow-hidden rounded-ios-xl bg-black">
          <canvas
            ref={canvasRef}

            aria-label={messages.Spectrogram}
            className="block h-80 w-full touch-none"
            onPointerMove={function readPointer<
              EventType extends React.PointerEvent<HTMLCanvasElement>,
            >(event: Readonly<EventType>) {
              const rect = event.currentTarget.getBoundingClientRect();
              setPointer({
                frequency: positionToFrequency(
                  1 - (event.clientY - rect.top) / rect.height,
                  nyquist,
                  settings.scale,
                ),
                time: ((event.clientX - rect.left) / rect.width) * duration,
              });
            }}
            onPointerLeave={function clearPointer() {
              setPointer(null);
            }}
          >
            {messages.Spectrogram}
          </canvas>
          <FrequencyAxis nyquist={nyquist} scale={settings.scale} />
          {pointer ? (
            <Text
              as="span"
              aria-live="polite"
              className="absolute top-2 right-2 rounded-ios-xs bg-black/60 px-2 py-0.5 text-ios-caption1 text-white tabular-nums"
            >
              {formatTime(pointer.time)} · {Math.round(pointer.frequency)} Hz
              {pointerNote ? ` · ${pointerNote.label}` : ""}
            </Text>
          ) : null}
        </div>
      ) : null}
      {spectrogram ? (
        <IosListSection className="px-0">
          <IosValueRow label={messages.Duration} value={formatTime(duration)} />
          <IosValueRow
            label={messages["Dominant Pitch"]}
            value={dominantNote ? `${dominant.toFixed(1)} Hz · ${dominantNote.label}` : "—"}
          />
          <ListActionRow
            label={messages["Save PNG"]}
            onClick={function savePng() {
              const canvas = canvasRef.current;
              if (!canvas) return;
              void consumeResult(canvasToBlob(canvas, "image/png"), function save(blob) {
                downloadBlob(blob, `${getBaseName(file.name)}-spectrogram.png`);
              });
            }}
          />
        </IosListSection>
      ) : null}
      {settingsSection}
    </div>
  );
}
