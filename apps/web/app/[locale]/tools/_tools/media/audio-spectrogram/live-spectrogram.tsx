"use client";
import type * as React from "react";

import { Text } from "@workspace/ui/components/text";
import { useEffect, useRef, useState } from "react";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { AudioSpectrogramMessageKey } from "./audio-spectrogram-messages";
import type { SpectrogramSettings } from "./spectrogram-settings";

import { IosListSection } from "../../../../../../components/ios/ios-list-section";
import { IosValueRow } from "../../../../../../components/ios/ios-value-row";
import { consumeResult } from "../../../../../../lib/consume-result";
import { downloadBlob } from "../../../../../../lib/download-blob";
import { canvasToBlob } from "../../../../../../lib/tools/images";
import { hasText } from "../../../../../../lib/values";
import { FloatingActionButton } from "../shared/floating-action-button";
import { ListActionRow } from "../shared/list-action-row";
import { frequencyToNote } from "../shared/note-names";
import { createColormapTable } from "./colormaps";
import { spectrogramHeight } from "./draw-spectrogram";
import { FrequencyAxis } from "./frequency-axis";
import { dominantFrequency } from "./spectrogram-analysis";
import { positionToFrequency } from "./spectrogram-scale";

interface LiveSpectrogramProps {
  readonly messages: ToolMessages<AudioSpectrogramMessageKey>;
  readonly settings: SpectrogramSettings;
}

interface LiveInput {
  readonly analyser: AnalyserNode;
  readonly context: AudioContext;
  readonly stream: MediaStream;
}

const liveWidth = 600;
const pitchUpdateMilliseconds = 100;

function releaseInput<InputType extends LiveInput>(input: Readonly<InputType> | null) {
  if (!input) return;
  for (const track of input.stream.getTracks()) track.stop();
  void input.context.close();
}

export function LiveSpectrogram({ messages, settings }: LiveSpectrogramProps): React.JSX.Element {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const inputRef = useRef<LiveInput | null>(null);
  const [isListening, setIsListening] = useState(false);
  const [pitch, setPitch] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [sampleRate, setSampleRate] = useState(48_000);

  useEffect(function releaseWhenHidden() {
    return function releaseMicrophone() {
      releaseInput(inputRef.current);
      inputRef.current = null;
      setIsListening(false);
    };
  }, []);

  useEffect(
    function drawWhileListening(): (() => void) | undefined {
      const input = inputRef.current;
      const canvas = canvasRef.current;
      const context = canvas?.getContext("2d");
      if (!isListening || !input || !canvas || !context) return undefined;
      const { analyser } = input;
      analyser.fftSize = Math.min(32_768, settings.windowSize);
      analyser.minDecibels = settings.minimumDecibels;
      analyser.maxDecibels = -10;
      analyser.smoothingTimeConstant = 0;
      const levels = new Float32Array(analyser.frequencyBinCount);
      const magnitudes = new Float32Array(analyser.frequencyBinCount);
      const table = createColormapTable(settings.colormap);
      const nyquist = input.context.sampleRate / 2;
      const binHertz = nyquist / analyser.frequencyBinCount;
      const rowBins = Array.from({ length: spectrogramHeight }, function binForRow(_, row) {
        const frequency = positionToFrequency(
          1 - (row + 0.5) / spectrogramHeight,
          nyquist,
          settings.scale,
        );
        return Math.min(
          analyser.frequencyBinCount - 1,
          Math.max(0, Math.round(frequency / binHertz)),
        );
      });
      const column = context.createImageData(1, spectrogramHeight);
      const range = analyser.maxDecibels - analyser.minDecibels;
      let frame = 0;
      let lastPitchUpdate = 0;
      function drawColumn(now: number) {
        if (!canvas || !context) return;
        analyser.getFloatFrequencyData(levels);
        context.drawImage(canvas, -1, 0);
        for (let row = 0; row < spectrogramHeight; row += 1) {
          const level = levels[rowBins[row] ?? 0] ?? -Infinity;
          const index = Math.round(
            Math.min(1, Math.max(0, (level - analyser.minDecibels) / range)) * 255,
          );
          column.data[row * 4] = table[index * 3] ?? 0;
          column.data[row * 4 + 1] = table[index * 3 + 1] ?? 0;
          column.data[row * 4 + 2] = table[index * 3 + 2] ?? 0;
          column.data[row * 4 + 3] = 255;
        }
        context.putImageData(column, liveWidth - 1, 0);
        if (settings.showPitch && now - lastPitchUpdate > pitchUpdateMilliseconds) {
          lastPitchUpdate = now;
          let loudest = -Infinity;
          for (let bin = 0; bin < levels.length; bin += 1) {
            const level = levels[bin] ?? -Infinity;
            loudest = Math.max(loudest, level);
            magnitudes[bin] = 10 ** (level / 20);
          }
          setPitch(
            loudest > settings.minimumDecibels + 30
              ? dominantFrequency(magnitudes, nyquist * 2, analyser.fftSize)
              : 0,
          );
        }
        frame = requestAnimationFrame(drawColumn);
      }
      frame = requestAnimationFrame(drawColumn);
      return function stopDrawing() {
        cancelAnimationFrame(frame);
      };
    },
    [isListening, settings],
  );

  async function startListening() {
    setError(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: { autoGainControl: false, echoCancellation: false, noiseSuppression: false },
      });
      const context = new AudioContext();
      const analyser = context.createAnalyser();
      context.createMediaStreamSource(stream).connect(analyser);
      inputRef.current = { analyser, context, stream };
      setSampleRate(context.sampleRate);
      setIsListening(true);
    } catch {
      setError(messages["Microphone access was denied or is unavailable."]);
    }
  }

  function stopListening() {
    releaseInput(inputRef.current);
    inputRef.current = null;
    setIsListening(false);
    setPitch(0);
  }

  const note = settings.showPitch ? frequencyToNote(pitch, settings.referencePitch) : null;

  return (
    <>
      <div className="relative mx-4 overflow-hidden rounded-ios-xl bg-black">
        <canvas
          ref={canvasRef}
          width={liveWidth}
          height={spectrogramHeight}
          aria-label={messages.Spectrogram}

          className="block h-72 w-full [image-rendering:pixelated]"
        >
          {messages.Spectrogram}
        </canvas>
        <FrequencyAxis nyquist={sampleRate / 2} scale={settings.scale} />
      </div>
      {hasText(error) ? (
        <Text role="alert" className="px-4 text-ios-footnote text-ios-red">
          {error}
        </Text>
      ) : null}
      <IosListSection
        className="px-0"
        footer={messages["Listening stays on this device; nothing is recorded."]}
      >
        {settings.showPitch ? (
          <>
            <IosValueRow
              label={messages.Frequency}
              value={pitch > 0 ? `${pitch.toFixed(1)} Hz` : "—"}
            />
            <IosValueRow
              label={messages.Note}
              value={note ? `${note.label} ${note.cents >= 0 ? "+" : ""}${note.cents}¢` : "—"}
            />
          </>
        ) : null}
        <ListActionRow
          label={messages["Save PNG"]}
          onClick={function savePng() {
            const canvas = canvasRef.current;
            if (!canvas) return;
            void consumeResult(canvasToBlob(canvas, "image/png"), function save(blob) {
              downloadBlob(blob, "live-spectrogram.png");
            });
          }}
        />
      </IosListSection>
      <FloatingActionButton
        label={isListening ? messages["Stop Listening"] : messages["Start Listening"]}
        onClick={function toggleListening() {
          if (isListening) stopListening();
          else void startListening();
        }}
      />
    </>
  );
}
