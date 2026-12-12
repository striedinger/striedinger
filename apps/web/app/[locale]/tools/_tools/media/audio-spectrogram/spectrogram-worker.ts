import type { Spectrogram } from "./spectrogram-analysis";

import { computeSpectrogram } from "./spectrogram-analysis";

export interface SpectrogramRequest {
  readonly id: number;
  readonly maximumColumns: number;
  readonly sampleRate: number;
  readonly samples: Readonly<Float32Array>;
  readonly windowSize: number;
}

export type SpectrogramReply =
  | { readonly id: number; readonly spectrogram: Spectrogram }
  | { readonly error: true; readonly id: number };

self.addEventListener(
  "message",
  function handleRequest(event: { readonly data: SpectrogramRequest }) {
    const { id, maximumColumns, sampleRate, samples, windowSize } = event.data;
    try {
      const spectrogram = computeSpectrogram(samples, sampleRate, windowSize, maximumColumns);
      const reply: SpectrogramReply = { id, spectrogram };
      self.postMessage(reply, [spectrogram.decibels.buffer, spectrogram.pitches.buffer]);
    } catch {
      const reply: SpectrogramReply = { error: true, id };
      self.postMessage(reply, []);
    }
  },
);

declare const self: Pick<Worker, "postMessage" | "addEventListener" | "removeEventListener">;
