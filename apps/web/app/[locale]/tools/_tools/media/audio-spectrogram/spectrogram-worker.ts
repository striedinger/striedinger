import type { Spectrogram } from "./spectrogram-analysis";

import { computeSpectrogram } from "./spectrogram-analysis";

export interface SpectrogramRequest {
  id: number;
  maximumColumns: number;
  sampleRate: number;
  samples: Float32Array;
  windowSize: number;
}

export type SpectrogramReply =
  | { id: number; spectrogram: Spectrogram }
  | { error: true; id: number };

self.addEventListener("message", function handleRequest(event: MessageEvent<SpectrogramRequest>) {
  const { id, maximumColumns, sampleRate, samples, windowSize } = event.data;
  try {
    const spectrogram = computeSpectrogram(samples, sampleRate, windowSize, maximumColumns);
    const reply: SpectrogramReply = { id, spectrogram };
    self.postMessage(reply, [spectrogram.decibels.buffer, spectrogram.pitches.buffer]);
  } catch {
    const reply: SpectrogramReply = { error: true, id };
    self.postMessage(reply, []);
  }
});

declare const self: Pick<Worker, "postMessage" | "addEventListener" | "removeEventListener">;
